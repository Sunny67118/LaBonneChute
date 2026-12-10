import "server-only";
import { getDb, type Queryable } from "./db";
import { getSettings } from "./settings";
import { notify } from "./notify";
import { log } from "./log";
import { assignLotToFlow, computeObservations, forecastOne, latestForecasts, loadObservations, mlEnabled, saveForecast, type FlowRow, type ForecastContext } from "./flows";
import { computeCoverage, saveCoverageRun, type NeedRow } from "./supply";
import { forecastOrgIds } from "./forecast-access";
import { statsForecast } from "@/lib/forecast/engine";
import { backtest, metrics, perFlowChoice, type Method } from "@/lib/forecast/backtest";
import { MIN_HISTORY, trainMl, type FlowSeries, type MlModel } from "@/lib/forecast/ml";
import { fillWeeks, isoDay, weekStart } from "@/lib/forecast/stats";
import { generateFlow, specByCode } from "@/lib/forecast/synthetic";
import { fmtQty } from "@/lib/forecast/coverage";

/**
 * Tâches du radar d'approvisionnement (chantier L4) : séries hebdomadaires, prévisions, couverture des besoins,
 * alertes, et entraînement mensuel du modèle ML (avec validation et choix par flux). Journal dans ml_job_runs.
 * Idempotent : relancer la tâche le même jour ne crée ni doublon d'alerte ni modèle supplémentaire.
 */

export const DEMO_ANCHOR_KEY = "demo_flows_anchor";
export const RETRAIN_DAYS = 28;
export const VALIDATION_WEEKS = 8;
export const CALIBRATION_WEEKS = 16;
const HORIZONS = [1, 4, 8, 12];

async function startJob(job: string, q: Queryable) {
  return (await q.one<{ id: string }>("insert into ml_job_runs(job) values ($1) returning id", [job]))!.id;
}
async function endJob(id: string, status: "ok" | "erreur", details: unknown, q: Queryable) {
  await q.query("update ml_job_runs set finished_at = now(), status = $2, details = $3 where id = $1", [id, status, JSON.stringify(details)]);
}

// ---------------------------------------------------------------------------------------------
// Données de démonstration : prolongées de façon déterministe (le passé ne change jamais)
// ---------------------------------------------------------------------------------------------

export async function upsertDemoObservations(flowId: string, code: string, anchor: Date, now: Date, q: Queryable): Promise<number> {
  const spec = specByCode(code);
  if (!spec) return 0;
  const weeks = generateFlow(spec, anchor, now);
  await q.query(
    `insert into flow_observations(flow_id, week, deposits, qty_kg, sold_kg, conform, disputes, spec_changed)
     select $1, (r->>'week')::date, (r->>'deposits')::int, (r->>'qty_kg')::numeric, coalesce((r->>'sold_kg')::numeric, 0),
            coalesce((r->>'conform')::int, 0), coalesce((r->>'disputes')::int, 0), coalesce((r->>'spec_changed')::boolean, false)
     from jsonb_array_elements($2::jsonb) r
     on conflict (flow_id, week) do update set deposits = excluded.deposits, qty_kg = excluded.qty_kg, sold_kg = excluded.sold_kg,
       conform = excluded.conform, disputes = excluded.disputes, spec_changed = excluded.spec_changed`,
    [flowId, JSON.stringify(weeks)],
  );
  return weeks.length;
}

export async function demoAnchor(q: Queryable): Promise<Date | null> {
  const r = await q.one<{ value: unknown }>("select value from settings where key = $1", [DEMO_ANCHOR_KEY]);
  return r ? new Date(String(r.value)) : null;
}

async function extendDemoFlows(now: Date, q: Queryable): Promise<number> {
  const anchor = await demoAnchor(q);
  if (!anchor) return 0;
  const flows = await q.query<{ id: string; spec_cluster: string }>("select id, spec_cluster from supply_flows where demo and spec_cluster like 'demo|%'");
  for (const f of flows) await upsertDemoObservations(f.id, f.spec_cluster.slice(5), anchor, now, q);
  return flows.length;
}

// ---------------------------------------------------------------------------------------------
// Modèle ML : entraînement, validation, activation, retour arrière
// ---------------------------------------------------------------------------------------------

export interface ActiveModel {
  version: string;
  model: MlModel;
  choice: ForecastContext["choice"];
  trained_at: string;
}

export async function loadActiveModel(q?: Queryable): Promise<ActiveModel | null> {
  const db = q ?? (await getDb());
  const r = await db.one<{ version: string; model: MlModel; metrics: { perFlow?: ForecastContext["choice"] }; trained_at: string }>(
    "select version, model, metrics, trained_at from model_registry where status = 'actif' and model is not null order by trained_at desc limit 1",
  );
  return r ? { version: r.version, model: r.model, choice: r.metrics?.perFlow ?? {}, trained_at: r.trained_at } : null;
}

async function allSeries(now: Date, q: Queryable): Promise<{ series: FlowSeries[]; demo: number }> {
  const flows = await q.query<FlowRow>("select * from supply_flows where status <> 'archive'");
  const series: FlowSeries[] = [];
  let demo = 0;
  for (const f of flows) {
    const obs = await loadObservations(f.id, q);
    if (!obs.length) continue;
    const weeks = fillWeeks(obs, now);
    if (weeks.length < MIN_HISTORY + VALIDATION_WEEKS) continue;
    series.push({ id: f.id, material: f.material, weeks, declared: f.declared });
    if (f.demo) demo++;
  }
  return { series, demo };
}

export type MetricsTable = Partial<Record<Method, Record<string, ReturnType<typeof metrics>>>>;

/**
 * Entraîne un modèle candidat : validation sur les 8 dernières semaines (origines glissantes ; le modèle de
 * validation ne voit que les semaines antérieures), choix ML/niveau 0 par flux, puis modèle final sur tout
 * l'historique. Activé seulement s'il bat le niveau 0 en perte pinball globale ; sinon reste « candidat ».
 */
export async function trainAndRegister(now = new Date(), q?: Queryable): Promise<{ version: string; status: "actif" | "candidat"; reason: string } | null> {
  const db = q ?? (await getDb());
  const { series, demo } = await allSeries(now, db);
  if (series.length < 3) return null;
  const t0 = Date.now();
  const { rows, model: valModel } = backtest(series, { testWeeks: VALIDATION_WEEKS, horizons: HORIZONS, nSims: 300, trainParams: { step: 2 }, calibrationWeeks: CALIBRATION_WEEKS });
  const table: MetricsTable = {};
  for (const m of ["naive_intervalle", "naive_an_dernier", "stats", "ml"] as Method[]) {
    table[m] = { all: metrics(rows, m) };
    for (const h of HORIZONS) table[m]![`h${h}`] = metrics(rows.filter((r) => r.h === h), m);
  }
  const perFlow = perFlowChoice(rows);
  const version = `gbm-${now.toISOString().slice(0, 16).replace(/[-:T]/g, "")}`;
  const model = trainMl(series, version, { step: 2 });
  // Élargissement des intervalles calibré hors échantillon (avant la période de validation), repris tel quel.
  model.widen = valModel?.widen ?? 1;
  const mlP = table.ml?.all?.pinball ?? Infinity;
  const stP = table.stats?.all?.pinball ?? Infinity;
  const better = mlP < stP;
  const status = better ? "actif" : "candidat";
  const reason = better ? `Perte pinball ML ${mlP.toFixed(3)} < niveau 0 ${stP.toFixed(3)} en validation.` : `Le ML ne bat pas le niveau 0 en validation (${mlP.toFixed(3)} ≥ ${stP.toFixed(3)}) : modèle conservé comme candidat.`;
  if (better) await db.query("update model_registry set status = 'archive' where status = 'actif'");
  await db.query(
    `insert into model_registry(version, kind, trained_at, dataset, metrics, params, model, status, demo) values ($1,'quantile_gbm',$2,$3,$4,$5,$6,$7,$8)
     on conflict (version) do nothing`,
    [
      version,
      now.toISOString(),
      JSON.stringify({ flows: series.length, demoFlows: demo, rows: model.trainedOn.rows, validationWeeks: VALIDATION_WEEKS, evalRows: rows.length }),
      JSON.stringify({ table, perFlow, reason, ms: Date.now() - t0 }),
      JSON.stringify({ trees: 120, depth: 3, lr: 0.08, minLeaf: 25, subsample: 0.7, step: 2, features: model.features.length, widen: model.widen, calibrationWeeks: CALIBRATION_WEEKS }),
      JSON.stringify(model),
      status,
      demo > 0, // contient des données de démonstration
    ],
  );
  return { version, status, reason };
}

/** Retour arrière : active une version enregistrée, archive l'actuelle. */
export async function activateModel(version: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const r = await db.one("select 1 from model_registry where version = $1 and model is not null", [version]);
  if (!r) throw new Error("Version introuvable");
  await db.query("update model_registry set status = case when version = $1 then 'actif' when status = 'actif' then 'archive' else status end", [version]);
}

export async function deactivateModels(q?: Queryable) {
  const db = q ?? (await getDb());
  await db.query("update model_registry set status = 'archive' where status = 'actif'");
}

// ---------------------------------------------------------------------------------------------
// Prévisions de tous les flux
// ---------------------------------------------------------------------------------------------

export async function forecastAll(now: Date, q: Queryable): Promise<{ flows: number; ml: number; insufficient: number }> {
  const s = await getSettings(q);
  const active = (await mlEnabled(q)) ? await loadActiveModel(q) : null;
  const ctx: ForecastContext = {
    now,
    model: active?.model ?? null,
    choice: active?.choice ?? {},
    minWeeks: Number(s.ml_min_weeks),
    minDeposits: Number(s.ml_min_deposits),
    statsMinDeposits: Number(s.flow_min_deposits),
  };
  const flows = await q.query<FlowRow>("select * from supply_flows where status <> 'archive'");
  // Économie de calcul (N1) : prévision complète seulement pour les flux utiles à au moins une organisation
  // ayant droit (propriétaire, besoin qui le rattache, ou suivi) ; sinon score et catégorie seulement.
  const entitled = await forecastOrgIds(q, now);
  const useful = new Set(
    (
      await q.query<{ id: string }>(
        `select f.id from supply_flows f where f.organization_id = any($1::uuid[])
         union select l.flow_id from need_flow_links l join supply_needs n on n.id = l.need_id where n.organization_id = any($1::uuid[])
         union select flow_id from flow_follows where organization_id = any($1::uuid[])`,
        [[...entitled]],
      )
    ).map((r) => r.id),
  );
  const out = { flows: 0, ml: 0, insufficient: 0, descriptive: 0 };
  for (const f of flows) {
    const obs = await loadObservations(f.id, q);
    const fc = useful.has(f.id) ? forecastOne(f, obs, ctx) : statsForecast({ id: f.id, material: f.material, observations: obs, declared: f.declared, now }, { minDeposits: ctx.statsMinDeposits, describeOnly: true });
    if (fc.descriptive) out.descriptive++;
    await saveForecast(f.id, fc, ctx.choice[f.id] ?? null, q);
    out.flows++;
    if (fc.level === "ml") out.ml++;
    if (fc.insufficient) out.insufficient++;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Alertes (une seule par clé : flux/besoin × semaine)
// ---------------------------------------------------------------------------------------------

async function once(key: string, q: Queryable): Promise<boolean> {
  const r = await q.query("insert into supply_alert_log(key) values ($1) on conflict do nothing returning key", [key]);
  return r.length > 0;
}

export async function supplyAlerts(now: Date, q: Queryable): Promise<number> {
  const s = await getSettings(q);
  const wk = isoDay(weekStart(now));
  let sent = 0;
  // Alertes prédictives : organisations ayant droit uniquement (suspendues sinon, reprises à la remontée).
  const entitled = await forecastOrgIds(q, now);
  const needs = (await q.query<NeedRow>("select * from supply_needs where active")).filter((n) => entitled.has(n.organization_id));
  // Abonnés d'un flux : besoins qui le rattachent + organisations qui le suivent.
  const watchers = await q.query<{ flow_id: string; org: string; need_id: string | null; alerts: NeedRow["alerts"] | null; label: string }>(
    `select l.flow_id, n.organization_id org, n.id need_id, n.alerts, f.label from need_flow_links l join supply_needs n on n.id = l.need_id join supply_flows f on f.id = l.flow_id where n.active
     union all
     select ff.flow_id, ff.organization_id, null, null, f.label from flow_follows ff join supply_flows f on f.id = ff.flow_id`,
  );
  const flowIds = [...new Set(watchers.map((w) => w.flow_id))];
  const fc = await latestForecasts(flowIds, q);
  const prev = new Map(
    (
      await q.query<{ flow_id: string; regularity_score: number | null }>(
        "select flow_id, regularity_score from (select flow_id, regularity_score, row_number() over (partition by flow_id order by computed_at desc) rn from flow_forecasts where flow_id = any($1::uuid[])) x where rn = 2",
        [flowIds],
      )
    ).map((r) => [r.flow_id, r.regularity_score]),
  );
  for (const w of watchers) {
    const f = fc.get(w.flow_id);
    if (!f || !entitled.has(w.org)) continue;
    const link = w.need_id ? `/app/acheter/approvisionnement/${w.need_id}` : `/app/acheter/sources/${w.flow_id}`;
    if ((w.alerts?.missing ?? true) && f.anomalies.some((a) => a.kind === "depot_manquant") && (await once(`missing|${w.flow_id}|${w.org}|${wk}`, q))) {
      await notify(w.org, { kind: "supply.missing", title: `Dépôt attendu non arrivé : ${w.label}`, body: "Le dépôt habituel de cette source n'a pas eu lieu. Vérifiez votre couverture.", link, scope: "buy" }, q);
      sent++;
    }
    const before = prev.get(w.flow_id);
    if ((w.alerts?.regularity ?? true) && before != null && f.regularity_score != null && before - f.regularity_score >= 15 && (await once(`reg|${w.flow_id}|${w.org}|${wk}`, q))) {
      await notify(w.org, { kind: "supply.regularity", title: `Régularité en baisse : ${w.label}`, body: "Le score de régularité de cette source a nettement baissé.", link, scope: "buy" }, q);
      sent++;
    }
  }
  const covs = new Map((await q.query<{ need_id: string; result: { probability: number; dominant: { label: string; share: number } | null } }>(
    "select distinct on (need_id) need_id, result from need_coverage_runs where scenario is null order by need_id, computed_at desc",
  )).map((r) => [r.need_id, r.result]));
  for (const n of needs) {
    const link = `/app/acheter/approvisionnement/${n.id}`;
    const c = covs.get(n.id);
    if (c && n.alerts.coverage && c.probability < Number(s.coverage_alert_threshold) && (await once(`cov|${n.id}|${wk}`, q))) {
      await notify(n.organization_id, { kind: "supply.coverage", title: `Besoin « ${n.name} » : couverture en baisse`, body: `Probabilité de couvrir le besoin : environ ${Math.round(c.probability * 100)} %. Consultez les recommandations.`, link, scope: "buy" }, q);
      sent++;
    }
    if (c?.dominant && n.alerts.dominant && c.dominant.share >= Number(s.dependency_alert_share) && (await once(`dom|${n.id}|${wk.slice(0, 7)}`, q))) {
      await notify(n.organization_id, { kind: "supply.dependency", title: `Besoin « ${n.name} » : dépendance à une source`, body: `${Math.round(c.dominant.share * 100)} % de la couverture repose sur ${c.dominant.label}.`, link, scope: "buy" }, q);
      sent++;
    }
    if (n.alerts.new_source) {
      const fresh = await q.query<{ id: string; label: string }>(
        `select f.id, f.label from supply_flows f join organizations b on b.id = $1
         where f.material = $2 and f.status = 'actif' and f.organization_id <> $1 and f.created_at > now() - interval '7 days'
           and distance_km(b.lat, b.lng, f.lat, f.lng) <= $3 and not exists (select 1 from need_flow_links l where l.need_id = $4 and l.flow_id = f.id)
         order by f.created_at desc limit 3`, // au plus 3 par besoin et par passage : pas de rafale
        [n.organization_id, n.material, n.radius_km, n.id],
      );
      for (const f of fresh)
        if (await once(`new|${n.id}|${f.id}`, q)) {
          await notify(n.organization_id, { kind: "supply.new_source", title: `Nouvelle source compatible : ${f.label}`, body: `Pour votre besoin « ${n.name} ».`, link: `/app/acheter/sources/${f.id}`, scope: "buy" }, q);
          sent++;
        }
    }
  }
  return sent;
}

// ---------------------------------------------------------------------------------------------
// Tâche complète
// ---------------------------------------------------------------------------------------------

export async function runFlowJobs(opts: { now?: Date; train?: "auto" | "force" | "never" } = {}, q?: Queryable) {
  const db = q ?? (await getDb());
  const now = opts.now ?? new Date();
  const job = await startJob("flux.quotidien", db);
  const report: Record<string, unknown> = {};
  try {
    report.demoExtended = await extendDemoFlows(now, db);
    // Lots publiés avant l'arrivée des flux (ou dont le rattachement a échoué) : rattrapage progressif.
    const orphans = await db.query<{ id: string }>(
      "select l.id from lots l where l.published_at is not null and not exists (select 1 from flow_lots fl where fl.lot_id = l.id) order by l.published_at limit 500",
    );
    for (const l of orphans) await assignLotToFlow(l.id, db);
    report.backfilled = orphans.length;
    const real = await db.query<{ id: string }>("select id from supply_flows where not demo and status <> 'archive'");
    for (const f of real) await computeObservations(f.id, db);
    report.observations = real.length;
    if ((opts.train ?? "auto") !== "never" && (await mlEnabled(db))) {
      const last = await db.one<{ trained_at: string }>("select trained_at from model_registry order by trained_at desc limit 1");
      const due = opts.train === "force" || !last || now.getTime() - new Date(last.trained_at).getTime() > RETRAIN_DAYS * 86400_000;
      if (due) {
        const tj = await startJob("ml.entrainement", db);
        try {
          const r = await trainAndRegister(now, db);
          await endJob(tj, "ok", r ?? { skipped: "moins de 3 flux avec assez d'historique" }, db);
          report.training = r;
        } catch (e) {
          await endJob(tj, "erreur", { error: String(e).slice(0, 300) }, db);
          report.training = "erreur";
        }
      }
    }
    report.forecasts = await forecastAll(now, db);
    const entitled = await forecastOrgIds(db, now);
    const needs = (await db.query<NeedRow>("select * from supply_needs where active")).filter((n) => entitled.has(n.organization_id));
    for (const n of needs) await saveCoverageRun(n.id, await computeCoverage(n, null, db, now), db);
    report.coverage = needs.length;
    report.alerts = await supplyAlerts(now, db);
    await db.query("delete from supply_alert_log where created_at < now() - interval '120 days'");
    await db.query("delete from ml_job_runs where started_at < now() - interval '180 days'");
    await endJob(job, "ok", report, db);
  } catch (e) {
    // Journal sans donnée personnelle : seulement le message technique.
    log.error("flows.job_failed", { error: String(e).slice(0, 300) });
    await endJob(job, "erreur", { ...report, error: String(e).slice(0, 300) }, db);
    report.error = true;
  }
  return report;
}

export { fmtQty };
