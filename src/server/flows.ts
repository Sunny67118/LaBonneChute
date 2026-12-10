import "server-only";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { getSettings } from "./settings";
import { loadSpecRefs } from "./specs";
import { audit, notify } from "./notify";
import { UserError } from "@/lib/errors";
import { materialLabel } from "@/lib/format";
import { compatibility, defsFor, type RequirementCriteria, type Specs, type Verdict } from "@/lib/specs";
import { clusterLabel, specCluster } from "@/lib/forecast/cluster";
import { buyerFlowView, type BuyerFlowView, type ViewMode, type Visibility } from "@/lib/forecast/privacy";
import { canForecast } from "./forecast-access";
import { mlEligible, mlEngine, statsForecast, type FlowForecast } from "@/lib/forecast/engine";
import { fillWeeks, isoDay, type Declared, type WeekObs } from "@/lib/forecast/stats";
import type { MlModel } from "@/lib/forecast/ml";

/**
 * Flux récurrents (chantier L1/L2/L5) : rattachement des lots, séries hebdomadaires, prévisions enregistrées,
 * vue vendeur (complète, ses propres données) et vue acheteur (agrégats seulement, jamais l'historique brut).
 */

export interface FlowRow {
  id: string;
  organization_id: string;
  material: string;
  spec_cluster: string;
  label: string;
  declared: Declared | null;
  status: "actif" | "pause" | "archive";
  visibility: Visibility;
  lat: number | null;
  lng: number | null;
  reference_specs: Specs;
  demo: boolean;
  created_at: string;
}

export interface ForecastRow {
  flow_id: string;
  computed_at: string;
  model_version: string;
  level: FlowForecast["level"];
  horizon_weeks: number;
  weekly: FlowForecast["weekly"];
  next_deposit: FlowForecast["next_deposit"];
  regularity_score: number | null;
  category: FlowForecast["category"] | null;
  profile: FlowForecast["profile"] | null;
  factors: (FlowForecast["factors"][number])[] | null;
  reliability: { cumulative?: FlowForecast["cumulative"]; p_deposit?: number[]; stats?: FlowForecast["stats"]; validation?: { stats: number; ml: number | null; use: "stats" | "ml" } | null; descriptive?: boolean } | null;
  n_observations: number;
  n_deposits: number;
  insufficient: boolean;
  anomalies: FlowForecast["anomalies"];
}

export const mlEnabled = async (q?: Queryable) => process.env.FEATURE_FLOW_ML !== "off" && (await getSettings(q)).feature_flow_ml !== false;

// ---------------------------------------------------------------------------------------------
// Rattachement des lots
// ---------------------------------------------------------------------------------------------

/**
 * À la publication : un lot remis en vente hérite du flux de son lot d'origine (confirmé d'office) ;
 * sinon, flux du même vendeur ayant la même clé de regroupement, créé au besoin. Idempotent.
 */
export async function assignLotToFlow(lotId: string, q?: Queryable): Promise<string | null> {
  const db = q ?? (await getDb());
  const lot = await db.one<{ id: string; seller_org_id: string; material: string; spec_designation: string | null; grade: string | null; specs: Specs; source_lot_id: string | null; lat: number | null; lng: number | null }>(
    "select id, seller_org_id, material, spec_designation, grade, specs, source_lot_id, lat, lng from lots where id = $1",
    [lotId],
  );
  if (!lot) return null;
  const existing = await db.one<{ flow_id: string }>("select flow_id from flow_lots where lot_id = $1", [lotId]);
  if (existing) return existing.flow_id;
  let flowId: string | null = null;
  let confirmed = false;
  if (lot.source_lot_id) {
    const inherited = await db.one<{ flow_id: string }>(
      "select fl.flow_id from flow_lots fl join supply_flows f on f.id = fl.flow_id where fl.lot_id = $1 and f.organization_id = $2",
      [lot.source_lot_id, lot.seller_org_id],
    );
    if (inherited) {
      flowId = inherited.flow_id;
      confirmed = true;
    }
  }
  if (!flowId) {
    const cluster = specCluster(lot);
    const f = await db.one<{ id: string }>(
      `insert into supply_flows(organization_id, material, spec_cluster, label, lat, lng, reference_specs)
       values ($1,$2,$3,$4,$5,$6,$7)
       on conflict (organization_id, spec_cluster) do update set updated_at = now() returning id`,
      [lot.seller_org_id, lot.material, cluster, clusterLabel(lot, materialLabel), lot.lat, lot.lng, JSON.stringify(lot.specs ?? {})],
    );
    flowId = f!.id;
  }
  await db.query("insert into flow_lots(flow_id, lot_id, confidence, confirmed) values ($1,$2,$3,$4) on conflict (lot_id) do nothing", [flowId, lotId, confirmed ? 1 : 0.8, confirmed]);
  await db.query("update supply_flows set reference_specs = $2, lat = coalesce($3, lat), lng = coalesce($4, lng), updated_at = now() where id = $1", [flowId, JSON.stringify(lot.specs ?? {}), lot.lat, lot.lng]);
  return flowId;
}

/** Le vendeur confirme le flux proposé, en choisit un autre, ou crée un flux à part (« new »). */
export async function setLotFlow(orgId: string, lotId: string, target: string, userId?: string): Promise<string> {
  const db = await getDb();
  const lot = await db.one<{ id: string; seller_org_id: string; material: string; spec_designation: string | null; grade: string | null; specs: Specs; lat: number | null; lng: number | null; reference: string }>(
    "select id, seller_org_id, material, spec_designation, grade, specs, lat, lng, reference from lots where id = $1",
    [lotId],
  );
  if (!lot || lot.seller_org_id !== orgId) throw new UserError("Lot introuvable.");
  let flowId = target;
  if (target === "new") {
    const f = await db.one<{ id: string }>(
      "insert into supply_flows(organization_id, material, spec_cluster, label, lat, lng, reference_specs) values ($1,$2,$3,$4,$5,$6,$7) returning id",
      [orgId, lot.material, `${specCluster(lot)}|${lot.reference}`, `${clusterLabel(lot, materialLabel)} (${lot.reference})`, lot.lat, lot.lng, JSON.stringify(lot.specs ?? {})],
    );
    flowId = f!.id;
  } else {
    const f = await db.one<{ id: string; material: string }>("select id, material from supply_flows where id = $1 and organization_id = $2 and not demo", [target, orgId]);
    if (!f) throw new UserError("Flux introuvable.");
    if (f.material !== lot.material) throw new UserError("Ce flux concerne une autre matière.");
  }
  await db.query(
    "insert into flow_lots(flow_id, lot_id, confidence, confirmed) values ($1,$2,1,true) on conflict (lot_id) do update set flow_id = excluded.flow_id, confidence = 1, confirmed = true",
    [flowId, lotId],
  );
  await audit("flow.lot_assign", { userId, orgId, targetType: "lot", targetId: lotId, details: { flowId } });
  return flowId;
}

export async function flowOfLot(lotId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  return db.one<{ flow_id: string; label: string; confirmed: boolean; n: number }>(
    `select fl.flow_id, f.label, fl.confirmed, (select count(*)::int from flow_lots x where x.flow_id = fl.flow_id) n
     from flow_lots fl join supply_flows f on f.id = fl.flow_id where fl.lot_id = $1`,
    [lotId],
  );
}

// ---------------------------------------------------------------------------------------------
// Série hebdomadaire (flux réels : calculée depuis les lots ; flux de démonstration : générée)
// ---------------------------------------------------------------------------------------------

export async function computeObservations(flowId: string, q?: Queryable): Promise<number> {
  const db = q ?? (await getDb());
  const rows = await db.query<{ week: string; deposits: number; qty_kg: number; sold_kg: number; avg_days: number | null; conform: number; disputes: number; designation: string }>(
    `select to_char(date_trunc('week', coalesce(l.available_from, l.published_at)), 'YYYY-MM-DD') as week,
            count(*)::int deposits,
            sum(l.estimated_weight_kg)::float qty_kg,
            coalesce(sum(case when t.id is not null then coalesce(l.actual_weight_kg, l.estimated_weight_kg) end), 0)::float sold_kg,
            avg(extract(epoch from (t.created_at - l.published_at)) / 86400)::float avg_days,
            count(*) filter (where t.status in ('receptionne','libere') and d.id is null)::int conform,
            count(d.id)::int disputes,
            min(coalesce(l.spec_designation, l.grade, ''))::text designation
     from flow_lots fl join lots l on l.id = fl.lot_id
     left join lateral (select id, status, created_at from transactions t where t.lot_id = l.id and t.status not in ('en_attente_paiement','annule','rembourse')
                        order by created_at desc limit 1) t on true
     left join lateral (select id from disputes where transaction_id = t.id limit 1) d on true
     where fl.flow_id = $1 and l.published_at is not null
     group by 1 order by 1`,
    [flowId],
  );
  await db.query("delete from flow_observations where flow_id = $1", [flowId]);
  let prev: string | null = null;
  for (const r of rows) {
    const changed = prev != null && r.designation !== prev;
    prev = r.designation;
    await db.query(
      "insert into flow_observations(flow_id, week, deposits, qty_kg, sold_kg, avg_days_to_sale, conform, disputes, spec_changed) values ($1,$2,$3,$4,$5,$6,$7,$8,$9)",
      [flowId, r.week, r.deposits, r.qty_kg, r.sold_kg, r.avg_days, r.conform, r.disputes, changed],
    );
  }
  return rows.length;
}

export async function loadObservations(flowId: string, q?: Queryable): Promise<WeekObs[]> {
  const db = q ?? (await getDb());
  const rows = await db.query<{ week: string; deposits: number; qty_kg: string; sold_kg: string; conform: number; disputes: number; spec_changed: boolean }>(
    "select to_char(week, 'YYYY-MM-DD') week, deposits, qty_kg, sold_kg, conform, disputes, spec_changed from flow_observations where flow_id = $1 order by week",
    [flowId],
  );
  return rows.map((r) => ({ week: r.week, deposits: r.deposits, qty_kg: Number(r.qty_kg), sold_kg: Number(r.sold_kg), conform: r.conform, disputes: r.disputes, spec_changed: r.spec_changed }));
}

// ---------------------------------------------------------------------------------------------
// Prévisions enregistrées
// ---------------------------------------------------------------------------------------------

export interface ForecastContext {
  now: Date;
  model: MlModel | null; // modèle actif (null : ML coupé ou aucun modèle)
  choice: Record<string, { stats: number; ml: number | null; use: "stats" | "ml" }>; // choix par flux (validation)
  minWeeks: number;
  minDeposits: number;
  statsMinDeposits: number;
}

export function forecastOne(flow: Pick<FlowRow, "id" | "material" | "declared">, obs: WeekObs[], ctx: ForecastContext): FlowForecast {
  const input = { id: flow.id, material: flow.material, observations: obs, declared: flow.declared, now: ctx.now };
  const c = ctx.choice[flow.id];
  // ML seulement si : modèle actif, historique suffisant ET le ML a battu le niveau 0 sur ce flux en validation.
  if (ctx.model && c?.use === "ml" && mlEligible(input, { minWeeks: ctx.minWeeks, minDeposits: ctx.minDeposits })) return mlEngine(ctx.model).forecast(input);
  return statsForecast(input, { minDeposits: ctx.statsMinDeposits });
}

export async function saveForecast(flowId: string, f: FlowForecast, validation: ForecastContext["choice"][string] | null, q?: Queryable) {
  const db = q ?? (await getDb());
  await db.query(
    `insert into flow_forecasts(flow_id, model_version, level, horizon_weeks, weekly, next_deposit, regularity_score, category, profile, factors, reliability,
       n_observations, n_deposits, insufficient, anomalies) values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15)`,
    [
      flowId, f.model_version, f.level, f.horizon_weeks, JSON.stringify(f.weekly), f.next_deposit ? JSON.stringify(f.next_deposit) : null, f.regularity_score, f.category, f.profile,
      JSON.stringify(f.factors), JSON.stringify({ cumulative: f.cumulative, p_deposit: f.p_deposit, stats: f.stats, validation, descriptive: f.descriptive ?? false }), f.n_observations, f.n_deposits, f.insufficient, JSON.stringify(f.anomalies),
    ],
  );
  // Historique court (comparaison d'une semaine à l'autre pour les alertes), pas d'accumulation.
  await db.query(
    "delete from flow_forecasts where flow_id = $1 and id not in (select id from flow_forecasts where flow_id = $1 order by computed_at desc limit 6)",
    [flowId],
  );
}

export async function latestForecasts(flowIds: string[], q?: Queryable): Promise<Map<string, ForecastRow>> {
  const db = q ?? (await getDb());
  if (!flowIds.length) return new Map();
  const rows = await db.query<ForecastRow>(
    "select distinct on (flow_id) * from flow_forecasts where flow_id = any($1::uuid[]) order by flow_id, computed_at desc",
    [flowIds],
  );
  return new Map(rows.map((r) => [r.flow_id, r]));
}

/** Prévision immédiate d'un flux (statistiques seules) : après une publication, sans attendre la tâche de nuit. */
export async function refreshFlowNow(flowId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const flow = await db.one<FlowRow>("select * from supply_flows where id = $1", [flowId]);
  if (!flow || flow.demo) return;
  await computeObservations(flowId, db);
  const s = await getSettings(db);
  const obs = await loadObservations(flowId, db);
  // Score et catégorie seulement : la prévision complète est calculée à la demande pour un ayant droit, ou la nuit.
  const f = statsForecast({ id: flow.id, material: flow.material, observations: obs, declared: flow.declared, now: new Date() }, { minDeposits: Number(s.flow_min_deposits), describeOnly: true });
  await saveForecast(flowId, f, null, db);
}

// ---------------------------------------------------------------------------------------------
// Vue acheteur (confidentialité)
// ---------------------------------------------------------------------------------------------

function factsOf(flow: Pick<FlowRow, "visibility">, f: ForecastRow | undefined) {
  const st = f?.reliability?.stats;
  return {
    visibility: flow.visibility,
    category: f?.category ?? null,
    profile: f?.profile ?? null,
    nDeposits: f?.n_deposits ?? 0,
    monthlyP50Kg: st?.monthlyP50Kg ?? null,
    nextDeposit: f?.next_deposit ? { from: f.next_deposit.from, to: f.next_deposit.to } : null,
    trendPerWeek: st?.trendPerWeek ?? null,
    specStability: st?.specStability ?? null,
    conformity: st?.conformity ?? null,
    nTransactions: st?.nTransactions ?? 0,
    insufficient: f?.insufficient ?? true,
    level: f?.level ?? "insuffisant",
  } as const;
}

export const viewOf = (flow: Pick<FlowRow, "visibility">, f: ForecastRow | undefined, mode: ViewMode = "full"): BuyerFlowView => buyerFlowView(factsOf(flow, f), mode);

/** Une prévision « descriptive » (sans simulation) n'est pas une prévision : à calculer à la demande pour un ayant droit. */
export const hasPrediction = (f: ForecastRow | undefined | null) => !!f && !f.insufficient && !f.reliability?.descriptive && (f.reliability?.cumulative?.length ?? 0) > 0;

/**
 * Calcul à la demande (réservé aux organisations ayant droit, appelé après le contrôle d'accès) : flux dont la
 * dernière prévision est seulement descriptive. Niveau 0, rapide (quelques millisecondes par flux).
 */
export async function ensurePredictions(flowIds: string[], q?: Queryable): Promise<Map<string, ForecastRow>> {
  const db = q ?? (await getDb());
  const fc = await latestForecasts(flowIds, db);
  const missing = flowIds.filter((id) => { const f = fc.get(id); return !f || (!f.insufficient && !hasPrediction(f)); });
  if (!missing.length) return fc;
  const s = await getSettings(db);
  for (const id of missing) {
    const flow = await db.one<FlowRow>("select * from supply_flows where id = $1", [id]);
    if (!flow) continue;
    const obs = await loadObservations(id, db);
    const f = statsForecast({ id, material: flow.material, observations: obs, declared: flow.declared, now: new Date() }, { minDeposits: Number(s.flow_min_deposits) });
    await saveForecast(id, f, fc.get(id)?.reliability?.validation ?? null, db);
  }
  return latestForecasts(flowIds, db);
}

/** Version sans prévision d'une ligne de prévision (formules sans droit) : score, catégorie, profil et passé seulement. */
export function stripPrediction(f: ForecastRow | null): ForecastRow | null {
  if (!f) return null;
  const st = f.reliability?.stats;
  return {
    ...f,
    weekly: [],
    next_deposit: null,
    anomalies: [],
    level: f.insufficient ? "insuffisant" : "stats",
    model_version: "",
    reliability: { descriptive: true, stats: st ? { ...st, monthlyP50Kg: null } : undefined },
  };
}

export interface BuyerSource {
  id: string;
  label: string;
  material: string;
  sellerName: string;
  city: string | null;
  distanceKm: number | null;
  demo: boolean;
  view: BuyerFlowView;
  following: boolean;
  computedAt: string | null;
  lots: { id: string; title: string; estimated_weight_kg: string }[];
}

/** Fiche « source » pour un acheteur : agrégats autorisés, lots actuellement en ligne, rien d'autre. */
export async function buyerSource(flowId: string, viewerOrgId: string): Promise<BuyerSource | null> {
  const db = await getDb();
  const f = await db.one<FlowRow & { seller_name: string; city: string | null; distance: number | null }>(
    `select f.*, o.name seller_name, o.city, distance_km(v.lat, v.lng, f.lat, f.lng) distance
     from supply_flows f join organizations o on o.id = f.organization_id left join organizations v on v.id = $2
     where f.id = $1 and f.status <> 'archive'`,
    [flowId, viewerOrgId],
  );
  if (!f) return null;
  const allowed = await canForecast(viewerOrgId, db);
  const fc = (allowed ? await ensurePredictions([flowId], db) : await latestForecasts([flowId], db)).get(flowId);
  const [follow, lots] = await Promise.all([
    db.one("select 1 from flow_follows where flow_id = $1 and organization_id = $2", [flowId, viewerOrgId]),
    db.query<{ id: string; title: string; estimated_weight_kg: string }>(
      "select l.id, l.title, l.estimated_weight_kg from flow_lots fl join lots l on l.id = fl.lot_id where fl.flow_id = $1 and l.status = 'publie' order by l.published_at desc limit 6",
      [flowId],
    ),
  ]);
  return {
    id: f.id,
    label: f.label,
    material: f.material,
    sellerName: f.seller_name,
    city: f.city,
    distanceKm: f.distance == null ? null : Math.round(Number(f.distance)),
    demo: f.demo,
    view: viewOf(f, fc, allowed ? "full" : "descriptive"),
    following: !!follow,
    computedAt: fc?.computed_at ?? null,
    lots,
  };
}

export interface CompatibleFlow {
  id: string;
  label: string;
  sellerName: string;
  distanceKm: number;
  demo: boolean;
  verdict: Verdict | null;
  view: BuyerFlowView;
}

/** Flux actifs compatibles avec une matière (et un cahier des charges) dans un rayon autour de l'acheteur. */
export async function compatibleFlows(buyerOrgId: string, o: { material: string; radiusKm: number; criteria?: RequirementCriteria | null; limit?: number; mode?: ViewMode }, q?: Queryable): Promise<CompatibleFlow[]> {
  const db = q ?? (await getDb());
  const rows = await db.query<FlowRow & { seller_name: string; distance: number }>(
    `select f.*, o.name seller_name, distance_km(b.lat, b.lng, f.lat, f.lng) distance
     from supply_flows f join organizations o on o.id = f.organization_id join organizations b on b.id = $1
     where f.material = $2 and f.status = 'actif' and f.organization_id <> $1 and f.lat is not null and b.lat is not null
       and distance_km(b.lat, b.lng, f.lat, f.lng) <= $3
     order by distance limit $4`,
    [buyerOrgId, o.material, o.radiusKm, o.limit ?? 50],
  );
  const refs = o.criteria ? await loadSpecRefs(db) : null;
  const fc = await latestForecasts(rows.map((r) => r.id), db);
  return rows.map((r) => ({
    id: r.id,
    label: r.label,
    sellerName: r.seller_name,
    distanceKm: Math.round(Number(r.distance)),
    demo: r.demo,
    verdict: refs && o.criteria ? compatibility(defsFor(refs.defs, r.material), { material: o.material, criteria: o.criteria }, { material: r.material, specs: r.reference_specs ?? {} }).verdict : null,
    view: viewOf(r, fc.get(r.id), o.mode ?? "descriptive"),
  }));
}

/** « Suivre cette source » (toutes formules) : notification de chaque nouveau lot publié par la source. */
export async function notifyFollowers(flowId: string, lotId: string, q?: Queryable): Promise<number> {
  const db = q ?? (await getDb());
  const lot = await db.one<{ title: string; seller_org_id: string }>("select title, seller_org_id from lots where id = $1", [lotId]);
  const flow = await db.one<{ label: string }>("select label from supply_flows where id = $1", [flowId]);
  if (!lot || !flow) return 0;
  const followers = await db.query<{ organization_id: string }>("select organization_id from flow_follows where flow_id = $1 and organization_id <> $2", [flowId, lot.seller_org_id]);
  for (const f of followers)
    await notify(f.organization_id, { kind: "source.new_lot", title: `Nouveau lot d'une source suivie : ${flow.label}`, body: lot.title, link: `/app/acheter/catalogue/${lotId}`, scope: "buy" }, db);
  return followers.length;
}

export async function setFollow(orgId: string, flowId: string, on: boolean) {
  const db = await getDb();
  const f = await db.one<{ organization_id: string }>("select organization_id from supply_flows where id = $1 and status <> 'archive'", [flowId]);
  if (!f) throw new UserError("Source introuvable.");
  if (f.organization_id === orgId) throw new UserError("C'est votre propre flux.");
  if (on) await db.query("insert into flow_follows(flow_id, organization_id) values ($1,$2) on conflict do nothing", [flowId, orgId]);
  else await db.query("delete from flow_follows where flow_id = $1 and organization_id = $2", [flowId, orgId]);
}

// ---------------------------------------------------------------------------------------------
// Vue vendeur
// ---------------------------------------------------------------------------------------------

export async function listSellerFlows(orgId: string) {
  const db = await getDb();
  const flows = await db.query<FlowRow & { lots: number; followers: number }>(
    `select f.*, (select count(*)::int from flow_lots x where x.flow_id = f.id) lots,
            (select count(*)::int from flow_follows x where x.flow_id = f.id) followers
     from supply_flows f where f.organization_id = $1 and f.status <> 'archive' order by f.demo, f.updated_at desc`,
    [orgId],
  );
  const allowed = await canForecast(orgId, db);
  const fc = allowed ? await ensurePredictions(flows.filter((f) => f.status === "actif").map((f) => f.id), db) : await latestForecasts(flows.map((f) => f.id), db);
  const fc2 = allowed ? new Map([...(await latestForecasts(flows.map((f) => f.id), db)), ...fc]) : fc;
  return flows.map((f) => ({ ...f, forecast: allowed ? (fc2.get(f.id) ?? null) : stripPrediction(fc2.get(f.id) ?? null), forecastLocked: !allowed }));
}

export async function getSellerFlow(orgId: string, flowId: string) {
  const db = await getDb();
  const flow = await db.one<FlowRow>("select * from supply_flows where id = $1 and organization_id = $2", [flowId, orgId]);
  if (!flow) return null;
  const [obs, lots, followers, needs] = await Promise.all([
    loadObservations(flowId, db),
    db.query<{ id: string; reference: string; title: string; status: string; estimated_weight_kg: string; published_at: string | null; available_from: string | null; confirmed: boolean }>(
      `select l.id, l.reference, l.title, l.status, l.estimated_weight_kg, l.published_at, l.available_from, fl.confirmed
       from flow_lots fl join lots l on l.id = fl.lot_id where fl.flow_id = $1 order by coalesce(l.published_at, l.created_at) desc limit 50`,
      [flowId],
    ),
    db.one<{ n: number }>("select count(*)::int n from flow_follows where flow_id = $1", [flowId]),
    db.one<{ n: number }>("select count(*)::int n from need_flow_links where flow_id = $1", [flowId]),
  ]);
  const allowed = await canForecast(orgId, db);
  const raw = (allowed ? await ensurePredictions([flowId], db) : await latestForecasts([flowId], db)).get(flowId) ?? null;
  const forecast = allowed ? raw : stripPrediction(raw);
  const others = await db.query<{ id: string; label: string }>("select id, label from supply_flows where organization_id = $1 and material = $2 and id <> $3 and status <> 'archive' and not demo", [orgId, flow.material, flowId]);
  return { flow, observations: obs, lots, followers: followers?.n ?? 0, linkedNeeds: needs?.n ?? 0, forecast, forecastLocked: !allowed, buyerView: viewOf(flow, raw ?? undefined, allowed ? "full" : "descriptive"), others };
}

export const DeclareSchema = z.object({
  frequency: z.enum(["hebdomadaire", "bimensuel", "mensuel", "trimestriel"]).nullable(),
  volume_kg: z.coerce.number().positive().max(1_000_000).nullable(),
  weekdays: z.array(z.coerce.number().int().min(0).max(6)).max(7).default([]),
});

export async function updateFlow(orgId: string, flowId: string, patch: { declared?: z.infer<typeof DeclareSchema> | null; visibility?: Visibility; status?: FlowRow["status"]; label?: string }, userId?: string) {
  const db = await getDb();
  const flow = await db.one<FlowRow>("select * from supply_flows where id = $1 and organization_id = $2", [flowId, orgId]);
  if (!flow) throw new UserError("Flux introuvable.");
  const declared = patch.declared === undefined ? flow.declared : patch.declared && (patch.declared.frequency || patch.declared.volume_kg) ? patch.declared : null;
  const label = patch.label?.trim() ? patch.label.trim().slice(0, 120) : flow.label;
  await db.query("update supply_flows set declared = $3, visibility = $4, status = $5, label = $6, updated_at = now() where id = $1 and organization_id = $2", [
    flowId, orgId, declared ? JSON.stringify(declared) : null, patch.visibility ?? flow.visibility, patch.status ?? flow.status, label,
  ]);
  await audit("flow.update", { userId, orgId, targetType: "supply_flow", targetId: flowId, details: { visibility: patch.visibility, status: patch.status, declared: !!declared } });
  if (!flow.demo) await refreshFlowNow(flowId).catch(() => undefined);
}

/** Conseils au vendeur pour rendre son flux plus lisible (sans jamais l'y obliger). */
export function sellerTips(forecast: ForecastRow | null, flow: Pick<FlowRow, "declared" | "visibility">): string[] {
  const tips: string[] = [];
  if (!flow.declared) tips.push("Déclarez votre rythme habituel (par exemple « chaque vendredi, environ 1 t ») : les acheteurs le verront comme une indication, sans engagement.");
  if (forecast?.insufficient) tips.push("Encore quelques dépôts et la régularité de ce flux sera calculée.");
  const f = forecast?.factors ?? [];
  const low = (k: string) => (f.find((x) => x.key === k)?.value ?? 1) < 0.5;
  if (low("punctuality")) tips.push("Publiez à jour fixe : la ponctualité compte pour 15 points du score.");
  if (low("spec")) tips.push("Gardez la même fiche technique d'un dépôt à l'autre, ou créez un flux distinct quand la nuance change.");
  if (flow.visibility !== "standard") tips.push("En visibilité standard, les acheteurs voient une fourchette de volume arrondie : c'est ce qui les incite à suivre votre source.");
  tips.push("Programmez vos prochains dépôts avec « Remettre en vente » et une date de disponibilité.");
  return tips;
}

export const weekLabel = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "short", timeZone: "UTC" });
export { fillWeeks, isoDay };
