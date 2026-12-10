import "server-only";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { getSettings } from "./settings";
import { audit } from "./notify";
import { compatibleFlows, ensurePredictions, viewOf, type FlowRow, type ForecastRow } from "./flows";
import { canForecast, requireForecast } from "./forecast-access";
import { UserError } from "@/lib/errors";
import type { RequirementCriteria } from "@/lib/specs";
import { MIN_DEPOSITS_FOR_VOLUME } from "@/lib/forecast/privacy";
import { estimateCapturableShare, recommend, simulateCoverage, type CoverageFlow, type CoverageResult, type Recommendation, type Scenario } from "@/lib/forecast/coverage";
import type { Quantiles } from "@/lib/forecast/stats";

/**
 * Besoins d'approvisionnement (chantier L3 niveau 2) : un acheteur décrit sa consommation, rattache des sources,
 * et obtient une couverture probabiliste. Ce qui sort d'ici vers le navigateur est arrondi et agrégé :
 * les sources en visibilité réduite, ou avec trop peu de dépôts, sont regroupées dans « Autres sources ».
 */

export const MAX_NEEDS_PER_ORG = 20;
export const MAX_LINKS_PER_NEED = 12;
export const COVERAGE_HORIZON = 12;

export const NeedSchema = z.object({
  name: z.string().trim().min(2).max(80),
  material: z.string().trim().min(2).max(40),
  requirement_id: z.uuid().nullable().default(null),
  qty_kg_per_period: z.coerce.number().positive().max(5_000_000),
  period_weeks: z.coerce.number().int().min(1).max(52),
  reaction_days: z.coerce.number().int().min(0).max(120),
  tolerance_pct: z.coerce.number().int().min(0).max(100),
  radius_km: z.coerce.number().int().min(5).max(500),
  capturable_share: z.coerce.number().min(0.05).max(1).nullable().default(null),
  alerts: z
    .object({ missing: z.boolean(), regularity: z.boolean(), new_source: z.boolean(), coverage: z.boolean(), dominant: z.boolean() })
    .default({ missing: true, regularity: true, new_source: true, coverage: true, dominant: true }),
});
export type NeedInput = z.infer<typeof NeedSchema>;

export interface NeedRow {
  id: string;
  organization_id: string;
  requirement_id: string | null;
  name: string;
  material: string;
  qty_kg_per_period: string;
  period_weeks: number;
  reaction_days: number;
  tolerance_pct: number;
  radius_km: number;
  capturable_share: string | null;
  alerts: NeedInput["alerts"];
  active: boolean;
  created_at: string;
}

export async function saveNeed(orgId: string, input: NeedInput, id?: string, userId?: string): Promise<string> {
  const db = await getDb();
  await requireForecast(orgId, db);
  if (input.requirement_id) {
    const r = await db.one<{ material: string }>("select material from buyer_requirements where id = $1 and organization_id = $2", [input.requirement_id, orgId]);
    if (!r) throw new UserError("Cahier des charges introuvable.");
    if (r.material !== input.material) throw new UserError("Le cahier des charges porte sur une autre matière.");
  }
  const args = [input.name, input.material, input.requirement_id, input.qty_kg_per_period, input.period_weeks, input.reaction_days, input.tolerance_pct, input.radius_km, input.capturable_share, JSON.stringify(input.alerts)];
  let needId: string;
  if (id) {
    const row = await db.one<{ id: string }>(
      `update supply_needs set name=$3, material=$4, requirement_id=$5, qty_kg_per_period=$6, period_weeks=$7, reaction_days=$8, tolerance_pct=$9,
       radius_km=$10, capturable_share=$11, alerts=$12, updated_at=now() where id=$1 and organization_id=$2 returning id`,
      [id, orgId, ...args],
    );
    if (!row) throw new UserError("Besoin introuvable.");
    needId = row.id;
  } else {
    const n = await db.one<{ n: number }>("select count(*)::int n from supply_needs where organization_id = $1", [orgId]);
    if ((n?.n ?? 0) >= MAX_NEEDS_PER_ORG) throw new UserError(`Maximum ${MAX_NEEDS_PER_ORG} besoins.`);
    const row = await db.one<{ id: string }>(
      `insert into supply_needs(organization_id, name, material, requirement_id, qty_kg_per_period, period_weeks, reaction_days, tolerance_pct, radius_km, capturable_share, alerts)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) returning id`,
      [orgId, ...args],
    );
    needId = row!.id;
  }
  await audit(id ? "need.update" : "need.create", { userId, orgId, targetType: "supply_need", targetId: needId });
  return needId;
}

export async function deleteNeed(orgId: string, id: string) {
  const db = await getDb();
  await db.query("delete from supply_needs where id = $1 and organization_id = $2", [id, orgId]);
}

export async function getNeed(orgId: string, id: string, q?: Queryable): Promise<NeedRow | null> {
  const db = q ?? (await getDb());
  return db.one<NeedRow>("select * from supply_needs where id = $1 and organization_id = $2", [id, orgId]);
}

export async function linkFlow(orgId: string, needId: string, flowId: string, on: boolean) {
  const db = await getDb();
  await requireForecast(orgId, db);
  const need = await getNeed(orgId, needId, db);
  if (!need) throw new UserError("Besoin introuvable.");
  if (!on) {
    await db.query("delete from need_flow_links where need_id = $1 and flow_id = $2", [needId, flowId]);
    return;
  }
  // Seules les sources compatibles (matière, rayon, hors de sa propre organisation) peuvent être rattachées.
  const ok = (await compatibleFlows(orgId, { material: need.material, radiusKm: need.radius_km, limit: 200 }, db)).some((f) => f.id === flowId);
  if (!ok) throw new UserError("Cette source n'est pas compatible avec ce besoin (matière ou distance).");
  const n = await db.one<{ n: number }>("select count(*)::int n from need_flow_links where need_id = $1", [needId]);
  if ((n?.n ?? 0) >= MAX_LINKS_PER_NEED) throw new UserError(`Maximum ${MAX_LINKS_PER_NEED} sources par besoin.`);
  await db.query("insert into need_flow_links(need_id, flow_id) values ($1,$2) on conflict do nothing", [needId, flowId]);
}

// ---------------------------------------------------------------------------------------------
// Part captable et couverture
// ---------------------------------------------------------------------------------------------

/** Historique de l'acheteur sur ses sources : kg achetés / kg publiés sur 12 mois. */
export async function capturableShare(need: NeedRow, flowIds: string[], q?: Queryable): Promise<{ share: number; source: "saisie" | "historique" | "defaut" }> {
  if (need.capturable_share != null) return { share: Number(need.capturable_share), source: "saisie" };
  const db = q ?? (await getDb());
  const fallback = Number((await getSettings(db)).capturable_share_default);
  if (!flowIds.length) return { share: fallback, source: "defaut" };
  const h = await db.one<{ published: number; bought: number; lots: number }>(
    `select coalesce(sum(l.estimated_weight_kg), 0)::float published,
            coalesce(sum(case when t.buyer_org_id = $2 then l.estimated_weight_kg end), 0)::float bought,
            count(*)::int lots
     from flow_lots fl join lots l on l.id = fl.lot_id
     left join lateral (select buyer_org_id from transactions t where t.lot_id = l.id and t.status not in ('en_attente_paiement','annule','rembourse') limit 1) t on true
     where fl.flow_id = any($1::uuid[]) and l.published_at > now() - interval '12 months'`,
    [flowIds, need.organization_id],
  );
  return estimateCapturableShare({ publishedKg: h?.published ?? 0, boughtKg: h?.bought ?? 0, lots: h?.lots ?? 0 }, fallback);
}

export interface LinkedSource {
  id: string;
  label: string;
  sellerName: string;
  distanceKm: number | null;
  visibility: FlowRow["visibility"];
  demo: boolean;
  category: string;
  insufficient: boolean;
  irregular: boolean;
  nextWindow?: string;
}

async function linkedFlows(need: NeedRow, q: Queryable) {
  return q.query<FlowRow & { seller_name: string; distance: number | null }>(
    `select f.*, o.name seller_name, distance_km(b.lat, b.lng, f.lat, f.lng) distance
     from need_flow_links nl join supply_flows f on f.id = nl.flow_id join organizations o on o.id = f.organization_id
     join organizations b on b.id = $2
     where nl.need_id = $1 and f.status <> 'archive' order by f.label`,
    [need.id, need.organization_id],
  );
}

/** Arrondi à 2 chiffres significatifs (pas de fausse précision, pas de reconstitution de volumes exacts). */
export const round2 = (x: number) => {
  if (!Number.isFinite(x) || x <= 0) return 0;
  const p = Math.pow(10, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / p) * p;
};

export interface SafeCoverage {
  horizon: number;
  needCum: number[];
  total: (Quantiles & { h: number })[];
  /** Séries empilées affichables : sources en visibilité standard avec assez de dépôts ; le reste agrégé. */
  stack: { id: string; label: string; p50: number[] }[];
  probability: number;
  probabilityByH: number[];
  shortfallP50: number;
  shortfallP90: number;
  shares: { id: string; label: string; share: number }[];
  hhi: number;
  dominant: { label: string; share: number } | null;
  sensitivity: { id: string; label: string; probabilityWithout: number }[];
  firstRiskWeek: number | null;
  recommendations: Recommendation[];
  capturable: { share: number; source: "saisie" | "historique" | "defaut" };
  sources: LinkedSource[];
  excluded: string[]; // sources sans prévision exploitable
  computedAt: string;
  demo: boolean;
  scenario: Scenario | null;
  weeks: string[];
}

const AUTRES = "Autres sources";

export async function computeCoverage(need: NeedRow, scenario: Scenario | null = null, q?: Queryable, now = new Date()): Promise<SafeCoverage> {
  const db = q ?? (await getDb());
  const s = await getSettings(db);
  const flows = await linkedFlows(need, db);
  // Appelé uniquement pour une organisation ayant droit (contrôle dans les appelants) : calcul à la demande si besoin.
  const fc = await ensurePredictions(flows.map((f) => f.id), db);
  const cap = await capturableShare(need, flows.map((f) => f.id), db);
  const usable: CoverageFlow[] = [];
  const excluded: string[] = [];
  const shown = new Set<string>();
  const sources: LinkedSource[] = flows.map((f) => {
    const r = fc.get(f.id);
    const v = viewOf(f, r, "full");
    const cum = r?.reliability?.cumulative;
    if (r && !r.insufficient && cum?.length) {
      usable.push({ id: f.id, label: f.label, cumulative: cum.slice(0, COVERAGE_HORIZON), share: cap.share });
      if (f.visibility === "standard" && r.n_deposits >= MIN_DEPOSITS_FOR_VOLUME) shown.add(f.id);
    } else excluded.push(f.label);
    return {
      id: f.id,
      label: f.label,
      sellerName: f.seller_name,
      distanceKm: f.distance == null ? null : Math.round(Number(f.distance)),
      visibility: f.visibility,
      demo: f.demo,
      category: v.category,
      insufficient: r?.insufficient ?? true,
      irregular: r?.category === "irregulier",
      nextWindow: v.nextWindow,
    };
  });
  const horizon = Math.min(COVERAGE_HORIZON, ...usable.map((u) => u.cumulative.length), COVERAGE_HORIZON);
  const needCov = { qtyPerPeriodKg: Number(need.qty_kg_per_period), periodWeeks: need.period_weeks, tolerancePct: need.tolerance_pct, reactionDays: need.reaction_days };
  const target = Number(s.coverage_target_probability);
  const res: CoverageResult = simulateCoverage(usable, needCov, { horizon, n: 3000, seed: 42, targetProbability: target, scenario: scenario ?? undefined, withSensitivity: true });
  const notFollowed = (await compatibleFlows(need.organization_id, { material: need.material, radiusKm: need.radius_km, limit: 100 }, db)).filter((f) => !flows.some((x) => x.id === f.id)).length;
  const recs = recommend(res, needCov, {
    today: now,
    target,
    dependencyShare: Number(s.dependency_alert_share),
    compatibleNotFollowed: notFollowed,
    radiusKm: need.radius_km,
    irregular: sources.filter((x) => x.irregular).map((x) => x.label),
  });
  // Agrégation des sources non affichables individuellement.
  const stack: SafeCoverage["stack"] = [];
  const other = new Array(horizon).fill(0);
  let hasOther = false;
  for (const p of res.perFlow) {
    if (shown.has(p.id)) stack.push({ id: p.id, label: p.label, p50: p.p50.map(round2) });
    else {
      hasOther = true;
      p.p50.forEach((v, i) => (other[i] += v));
    }
  }
  if (hasOther) stack.push({ id: "autres", label: AUTRES, p50: other.map(round2) });
  const mask = (id: string, label: string) => (shown.has(id) || id.startsWith("scenario") ? label : AUTRES);
  const shareMap = new Map<string, { id: string; label: string; share: number }>();
  for (const x of res.shares) {
    const label = mask(x.id, x.label);
    const k = label === AUTRES ? "autres" : x.id;
    const cur = shareMap.get(k) ?? { id: k, label, share: 0 };
    cur.share += x.share;
    shareMap.set(k, cur);
  }
  const monday = new Date(now);
  monday.setUTCDate(monday.getUTCDate() - ((monday.getUTCDay() + 6) % 7) + 7);
  const weeks = Array.from({ length: horizon }, (_, i) => new Date(monday.getTime() + i * 7 * 86400_000).toISOString().slice(0, 10));
  return {
    horizon,
    needCum: res.needCum.map(round2),
    total: res.total.map((t) => ({ h: t.h, p10: round2(t.p10), p50: round2(t.p50), p90: round2(t.p90) })),
    stack,
    probability: Math.round(res.probability * 20) / 20, // par pas de 5 %
    probabilityByH: res.probabilityByH.map((p) => Math.round(p * 20) / 20),
    shortfallP50: round2(res.shortfallP50),
    shortfallP90: round2(res.shortfallP90),
    shares: [...shareMap.values()].map((x) => ({ ...x, share: Math.round(x.share * 20) / 20 })).sort((a, b) => b.share - a.share),
    hhi: Math.round(res.hhi * 100) / 100,
    dominant: res.dominant ? { label: mask(res.dominant.id, res.dominant.label), share: Math.round(res.dominant.share * 20) / 20 } : null,
    sensitivity: res.sensitivity.map((x) => ({ id: x.id, label: mask(x.id, x.label), probabilityWithout: Math.round(x.probabilityWithout * 20) / 20 })),
    firstRiskWeek: res.firstRiskWeek,
    recommendations: recs.map((r) => ({ ...r, text: r.text, qtyKg: r.qtyKg != null ? round2(r.qtyKg) : undefined })),
    capturable: cap,
    sources,
    excluded,
    computedAt: now.toISOString(),
    demo: flows.some((f) => f.demo),
    scenario,
    weeks,
  };
}

/** Couverture enregistrée (situation actuelle) : calculée par la tâche de nuit ou à la demande. */
export async function saveCoverageRun(needId: string, result: SafeCoverage, q?: Queryable) {
  const db = q ?? (await getDb());
  await db.query("insert into need_coverage_runs(need_id, horizon_weeks, scenario, result) values ($1,$2,$3,$4)", [needId, result.horizon, result.scenario ? JSON.stringify(result.scenario) : null, JSON.stringify(result)]);
  await db.query(
    "delete from need_coverage_runs where need_id = $1 and id not in (select id from need_coverage_runs where need_id = $1 order by computed_at desc limit 10)",
    [needId],
  );
}

export async function latestCoverage(needIds: string[], q?: Queryable): Promise<Map<string, SafeCoverage>> {
  const db = q ?? (await getDb());
  if (!needIds.length) return new Map();
  const rows = await db.query<{ need_id: string; result: SafeCoverage }>(
    "select distinct on (need_id) need_id, result from need_coverage_runs where need_id = any($1::uuid[]) and scenario is null order by need_id, computed_at desc",
    [needIds],
  );
  return new Map(rows.map((r) => [r.need_id, r.result]));
}

export async function listNeeds(orgId: string) {
  const db = await getDb();
  const needs = await db.query<NeedRow & { links: number; requirement_name: string | null }>(
    `select n.*, (select count(*)::int from need_flow_links l where l.need_id = n.id) links, r.name requirement_name
     from supply_needs n left join buyer_requirements r on r.id = n.requirement_id where n.organization_id = $1 order by n.created_at`,
    [orgId],
  );
  // Sans droit aux prévisions : les besoins sont conservés et listés, mais aucune couverture n'est renvoyée.
  const allowed = await canForecast(orgId, db);
  const cov = allowed ? await latestCoverage(needs.map((n) => n.id), db) : new Map<string, SafeCoverage>();
  return needs.map((n) => ({ ...n, coverage: cov.get(n.id) ?? null, locked: !allowed }));
}

/** Détail d'un besoin pour son propriétaire : couverture (enregistrée ou recalculée), sources compatibles non suivies. */
export async function needDetail(orgId: string, id: string) {
  const db = await getDb();
  await requireForecast(orgId, db);
  const need = await getNeed(orgId, id, db);
  if (!need) return null;
  let coverage = (await latestCoverage([id], db)).get(id) ?? null;
  const stale = !coverage || Date.now() - new Date(coverage.computedAt).getTime() > 36 * 3600_000;
  if (stale) {
    coverage = await computeCoverage(need, null, db);
    await saveCoverageRun(id, coverage, db);
  }
  const criteria = need.requirement_id ? (await db.one<{ criteria: RequirementCriteria }>("select criteria from buyer_requirements where id = $1", [need.requirement_id]))?.criteria ?? null : null;
  const linked = new Set(coverage!.sources.map((s) => s.id));
  const candidates = (await compatibleFlows(orgId, { material: need.material, radiusKm: need.radius_km, criteria, limit: 30, mode: "full" }, db)).filter((f) => !linked.has(f.id) && f.verdict !== "non_conforme");
  return { need, coverage: coverage!, candidates };
}

export const ScenarioSchema = z.object({
  removeFlowIds: z.array(z.uuid()).max(MAX_LINKS_PER_NEED).optional(),
  needFactor: z.coerce.number().min(0.1).max(5).optional(),
  shareOverride: z.coerce.number().min(0.05).max(1).optional(),
  addFlowIds: z.array(z.uuid()).max(5).optional(),
});

/** Scénario « et si… » (calcul à la demande, < 2 s ; non enregistré comme situation actuelle). */
export async function scenarioCoverage(orgId: string, needId: string, raw: unknown): Promise<SafeCoverage> {
  const sc = ScenarioSchema.parse(raw);
  const db = await getDb();
  await requireForecast(orgId, db);
  const need = await getNeed(orgId, needId, db);
  if (!need) throw new UserError("Besoin introuvable.");
  const scenario: Scenario = { removeFlowIds: sc.removeFlowIds, needFactor: sc.needFactor, shareOverride: sc.shareOverride };
  if (sc.addFlowIds?.length) {
    const ok = new Set((await compatibleFlows(orgId, { material: need.material, radiusKm: need.radius_km, limit: 200 }, db)).map((f) => f.id));
    const ids = sc.addFlowIds.filter((x) => ok.has(x));
    const fc = await ensurePredictions(ids, db);
    const cap = await capturableShare(need, [], db);
    const labels = new Map((await db.query<{ id: string; label: string }>("select id, label from supply_flows where id = any($1::uuid[])", [ids])).map((r) => [r.id, r.label]));
    scenario.addFlows = ids
      .map((fid) => ({ fid, r: fc.get(fid) as ForecastRow | undefined }))
      .filter((x) => x.r && !x.r.insufficient && x.r.reliability?.cumulative?.length)
      .map((x, i) => ({ id: `scenario-${i}`, label: `${labels.get(x.fid) ?? "Source ajoutée"} (ajoutée)`, cumulative: x.r!.reliability!.cumulative!.slice(0, COVERAGE_HORIZON), share: cap.share }));
  }
  return computeCoverage(need, scenario, db);
}
