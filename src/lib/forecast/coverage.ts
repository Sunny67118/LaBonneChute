/**
 * Niveau 2 — couverture d'un besoin acheteur par un portefeuille de sources (chantier L3).
 * Simulation conjointe (Monte-Carlo, graine fixe) des quantités cumulées des flux suivis, multipliées par la
 * part captable ; probabilité de couverture, manque P50/P90, dépendance (Herfindahl–Hirschman), sensibilité.
 * Hypothèse : flux indépendants entre eux ; au sein d'un flux, trajectoire cohérente d'une semaine à l'autre
 * (un même tirage uniforme sert à tous les horizons : un flux « en bas de fourchette » le reste).
 */
import { Rng, clamp } from "./rng";
import type { Quantiles } from "./stats";

export interface CoverageFlow {
  id: string;
  label: string;
  /** Quantités cumulées prévues, h = 1..H semaines. */
  cumulative: (Quantiles & { h: number })[];
  /** Part captable 0..1 (concurrence entre acheteurs). */
  share: number;
}

export interface CoverageNeed {
  qtyPerPeriodKg: number;
  periodWeeks: number;
  tolerancePct: number;
  reactionDays: number;
}

export interface Scenario {
  removeFlowIds?: string[];
  needFactor?: number;
  addFlows?: CoverageFlow[];
  shareOverride?: number;
}

export interface CoverageResult {
  horizon: number;
  needCum: number[];
  total: (Quantiles & { h: number })[];
  perFlow: { id: string; label: string; p50: number[]; share: number }[];
  /** Probabilité de couvrir au moins (100 − tolérance) % du besoin à l'horizon. */
  probability: number;
  probabilityByH: number[];
  shortfallP50: number;
  shortfallP90: number;
  /** Parts de la couverture attendue par source (somme = 1). */
  shares: { id: string; label: string; share: number }[];
  hhi: number;
  dominant: { id: string; label: string; share: number } | null;
  sensitivity: { id: string; label: string; probabilityWithout: number }[];
  /** Première semaine où la probabilité passe sous la cible (null : jamais sur l'horizon). */
  firstRiskWeek: number | null;
}

/** Fonction quantile linéaire par morceaux à travers P10/P50/P90, queues extrapolées, jamais négative. */
export function invQuantile(q: Quantiles, u: number): number {
  const lo = Math.max(0, q.p10 - (q.p50 - q.p10));
  const hi = q.p90 + (q.p90 - q.p50);
  const pts: [number, number][] = [
    [0, lo],
    [0.1, q.p10],
    [0.5, q.p50],
    [0.9, q.p90],
    [1, hi],
  ];
  for (let i = 1; i < pts.length; i++)
    if (u <= pts[i][0]) {
      const [u0, v0] = pts[i - 1];
      const [u1, v1] = pts[i];
      return Math.max(0, v0 + ((v1 - v0) * (u - u0)) / (u1 - u0));
    }
  return Math.max(0, hi);
}

const needAt = (need: CoverageNeed, h: number, factor: number) => (need.qtyPerPeriodKg * factor * h) / need.periodWeeks;

export function simulateCoverage(
  flows: CoverageFlow[],
  need: CoverageNeed,
  opts: { horizon: number; n?: number; seed?: number; targetProbability?: number; scenario?: Scenario; withSensitivity?: boolean } = { horizon: 8 },
): CoverageResult {
  const sc = opts.scenario ?? {};
  const n = opts.n ?? 4000;
  const H = opts.horizon;
  const target = opts.targetProbability ?? 0.9;
  const all = [...flows.filter((f) => !sc.removeFlowIds?.includes(f.id)), ...(sc.addFlows ?? [])].map((f) => ({ ...f, share: clamp(sc.shareOverride ?? f.share, 0, 1) }));
  const factor = sc.needFactor ?? 1;
  const needCum = Array.from({ length: H }, (_, i) => needAt(need, i + 1, factor));
  const threshold = 1 - need.tolerancePct / 100;
  const rng = new Rng(opts.seed ?? 42);
  const totals: number[][] = Array.from({ length: H }, () => []);
  const perFlowSum = all.map(() => new Array(H).fill(0));
  const perFlowDraws: number[][] = all.map(() => []);
  for (let s = 0; s < n; s++) {
    const row = new Array(H).fill(0);
    all.forEach((f, i) => {
      const u = rng.next();
      for (let h = 0; h < H; h++) {
        const q = f.cumulative[Math.min(h, f.cumulative.length - 1)];
        const v = q ? invQuantile(q, u) * f.share : 0;
        row[h] += v;
        perFlowSum[i][h] += v;
        if (h === H - 1) perFlowDraws[i].push(v);
      }
    });
    for (let h = 0; h < H; h++) totals[h].push(row[h]);
  }
  const sortedTotals = totals.map((a) => [...a].sort((x, y) => x - y));
  const q = (a: number[], p: number) => a[Math.min(a.length - 1, Math.max(0, Math.floor(p * (a.length - 1))))] ?? 0;
  const probabilityByH = sortedTotals.map((a, h) => a.filter((v) => v >= needCum[h] * threshold).length / Math.max(1, a.length));
  const lastTotals = sortedTotals[H - 1] ?? [];
  const shortfalls = lastTotals.map((v) => Math.max(0, needCum[H - 1] - v)).sort((x, y) => x - y);
  const expected = all.map((f, i) => ({ id: f.id, label: f.label, v: perFlowSum[i][H - 1] / n }));
  const sumE = expected.reduce((s, e) => s + e.v, 0);
  const shares = expected.map((e) => ({ id: e.id, label: e.label, share: sumE > 0 ? e.v / sumE : 0 })).sort((a, b) => b.share - a.share);
  const hhi = shares.reduce((s, x) => s + x.share ** 2, 0);
  const res: CoverageResult = {
    horizon: H,
    needCum,
    total: sortedTotals.map((a, h) => ({ h: h + 1, p10: q(a, 0.1), p50: q(a, 0.5), p90: q(a, 0.9) })),
    perFlow: all.map((f, i) => ({ id: f.id, label: f.label, share: f.share, p50: perFlowSum[i].map((v) => v / n) })),
    probability: probabilityByH[H - 1] ?? 0,
    probabilityByH,
    shortfallP50: q(shortfalls, 0.5),
    shortfallP90: q(shortfalls, 0.9),
    shares,
    hhi,
    dominant: shares[0] && shares.length > 0 ? { ...shares[0] } : null,
    sensitivity: [],
    firstRiskWeek: (() => {
      const i = probabilityByH.findIndex((p) => p < target);
      return i < 0 ? null : i + 1;
    })(),
  };
  if (opts.withSensitivity !== false && all.length > 1)
    res.sensitivity = all.map((f) => ({
      id: f.id,
      label: f.label,
      probabilityWithout: simulateCoverage(flows, need, { ...opts, n: Math.min(n, 1500), withSensitivity: false, scenario: { ...sc, removeFlowIds: [...(sc.removeFlowIds ?? []), f.id] } }).probability,
    }));
  return res;
}

// ---------------------------------------------------------------------------------------------
// Part captable : ce qu'un acheteur obtient réellement d'un flux (concurrence entre acheteurs).
// ---------------------------------------------------------------------------------------------
/**
 * Estimation à partir de l'historique de l'acheteur sur les flux qu'il suit (kg achetés / kg publiés),
 * rapprochée de la valeur prudente par défaut avec 3 pseudo-observations ; bornée 5 %–100 %.
 */
export function estimateCapturableShare(h: { publishedKg: number; boughtKg: number; lots: number }, fallback: number): { share: number; source: "historique" | "defaut" } {
  if (h.lots < 3 || h.publishedKg <= 0) return { share: fallback, source: "defaut" };
  const observed = clamp(h.boughtKg / h.publishedKg, 0, 1);
  return { share: clamp((observed * h.lots + fallback * 3) / (h.lots + 3), 0.05, 1), source: "historique" };
}

// ---------------------------------------------------------------------------------------------
// Recommandations (français simple, chiffrées sans fausse précision)
// ---------------------------------------------------------------------------------------------
/** Arrondi lisible : 2 chiffres significatifs (« 0,8 t », « 350 kg »), jamais « 2,347 t ». */
export function fmtQty(kg: number): string {
  if (!Number.isFinite(kg) || kg <= 0) return "0 kg";
  const round2 = (x: number) => {
    const p = Math.pow(10, Math.floor(Math.log10(x)) - 1);
    return Math.round(x / p) * p;
  };
  if (kg < 950) return `${round2(kg).toLocaleString("fr-FR")} kg`;
  return `${round2(kg / 1000).toLocaleString("fr-FR", { maximumFractionDigits: 1 })} t`;
}

export interface Recommendation {
  kind: "acheter_neuf" | "deuxieme_source" | "dependance" | "surveiller" | "ok";
  text: string;
  qtyKg?: number;
  date?: string;
}

export function recommend(
  r: CoverageResult,
  need: CoverageNeed,
  ctx: { today: Date; target: number; dependencyShare: number; compatibleNotFollowed: number; radiusKm: number; irregular: string[] },
): Recommendation[] {
  const out: Recommendation[] = [];
  const pct = (x: number) => `${Math.round(x * 100)} %`;
  if (r.probability < ctx.target && r.shortfallP90 > 0) {
    const days = Math.max(0, (r.firstRiskWeek ?? r.horizon) * 7 - need.reactionDays);
    const d = new Date(ctx.today.getTime() + days * 86400_000);
    out.push({
      kind: "acheter_neuf",
      qtyKg: r.shortfallP90,
      date: d.toISOString().slice(0, 10),
      text: `Prévoyez environ ${fmtQty(r.shortfallP90)} de matière neuve (ou d'une autre source) d'ici le ${d.toLocaleDateString("fr-FR", { day: "numeric", month: "long" })} : c'est le manque possible dans 9 cas sur 10.`,
    });
  }
  if (r.dominant && r.shares.length >= 1 && r.dominant.share >= ctx.dependencyShare)
    out.push({ kind: "dependance", text: `${pct(r.dominant.share)} de votre couverture repose sur une seule source (${r.dominant.label}) : dépendance forte.` });
  if ((r.probability < ctx.target || (r.dominant?.share ?? 0) >= ctx.dependencyShare) && ctx.compatibleNotFollowed > 0)
    out.push({ kind: "deuxieme_source", text: `Ajoutez une source : ${ctx.compatibleNotFollowed} source(s) régulière(s) compatible(s) à moins de ${ctx.radiusKm} km.` });
  for (const l of ctx.irregular.slice(0, 3)) out.push({ kind: "surveiller", text: `La source « ${l} » est devenue irrégulière : surveillez-la.` });
  if (!out.length) out.push({ kind: "ok", text: `Votre besoin est couvert dans ${pct(r.probability)} des cas simulés : rien à faire pour l'instant.` });
  return out;
}
