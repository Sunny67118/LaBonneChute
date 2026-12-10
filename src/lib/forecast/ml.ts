/**
 * Niveau 1 — modèle de machine learning (chantier L3).
 * Un modèle GLOBAL (entraîné sur tous les flux, utile quand chacun a peu de données) prédit la quantité
 * CUMULÉE des h prochaines semaines, h = 1..12, pour les quantiles 10 %, 50 % et 90 %. L'ajustement LOCAL
 * passe par la mise à l'échelle : la cible et les retards sont divisés par le niveau propre du flux
 * (moyenne des 26 dernières semaines), puis la prédiction est remultipliée par ce niveau.
 * Variables : retards, moyennes et volatilité glissantes, dépôts récents, intervalles, ancienneté,
 * saisonnalité (semaine de l'année), famille, volume déclaré, tendance, même période l'an dernier,
 * et la prévision Croston/SBA du niveau 0 (combinaison des deux niveaux).
 */
import { DEFAULT_GBM, pinball, predictQuantile, trainQuantile, type GbmParams, type QuantileModel } from "./gbm";
import { DECLARED_INTERVAL_DAYS, FAMILY_PRIORS, crostonSBA, type Declared, type Quantiles, type WeekObs } from "./stats";
import { clamp, mean, quantile, sd } from "./rng";

export const FAMILIES = ["acier", "inox", "aluminium", "cuivre_laiton", "bois", "plastique", "autre"];
export const FEATURE_NAMES = [
  "horizon",
  "lag1",
  "lag2",
  "lag3",
  "lag4",
  "moy4",
  "moy12",
  "volat12",
  "depots4",
  "depots12",
  "sem_depuis_dernier",
  "intervalle_median",
  "cv_intervalle",
  "anciennete",
  "saison_sin",
  "saison_cos",
  "mois_cible",
  "declare",
  "tendance",
  "an_dernier",
  "sba",
  "famille",
];
export const MAX_H = 12;
export const MIN_HISTORY = 12;

export interface FlowSeries {
  id: string;
  material: string;
  weeks: WeekObs[]; // contiguës (fillWeeks)
  declared?: Declared | null;
}

const priorWeekly = (material: string) => {
  const p = FAMILY_PRIORS[material] ?? FAMILY_PRIORS.autre;
  return (p.qtyKg * 7) / p.intervalDays;
};

/** Niveau propre du flux à l'origine t (kg / semaine), jamais nul. */
export function scaleAt(fs: FlowSeries, t: number): number {
  const w = fs.weeks.slice(Math.max(0, t - 25), t + 1).map((x) => x.qty_kg);
  const m = mean(w);
  return m > 0 ? m : priorWeekly(fs.material) * 0.5;
}

export function featuresAt(fs: FlowSeries, t: number, h: number): { x: number[]; scale: number } {
  const W = fs.weeks;
  const scale = scaleAt(fs, t);
  const q = (i: number) => (i >= 0 && i <= t ? W[i].qty_kg / scale : 0);
  const win = (n: number) => W.slice(Math.max(0, t - n + 1), t + 1);
  const dep = (n: number) => win(n).reduce((s, x) => s + x.deposits, 0);
  let last = -1;
  for (let i = t; i >= 0; i--)
    if (W[i].deposits > 0) {
      last = i;
      break;
    }
  const depIdx: number[] = [];
  for (let i = 0; i <= t; i++) if (W[i].deposits > 0) depIdx.push(i);
  const gaps = depIdx.slice(1).map((v, i) => v - depIdx[i]);
  const gs = [...gaps].sort((a, b) => a - b);
  const target = new Date(`${W[t].week}T00:00:00Z`);
  target.setUTCDate(target.getUTCDate() + 7 * h);
  const woy = Math.floor((target.getTime() - Date.UTC(target.getUTCFullYear(), 0, 1)) / (7 * 86400_000));
  const r12 = win(12).map((x) => x.qty_kg / scale);
  const ys = win(26).map((x) => x.qty_kg);
  let trend = 0;
  if (ys.length >= 8) {
    const xs = ys.map((_, i) => i);
    const mx = mean(xs);
    const my = mean(ys);
    const den = xs.reduce((s, x) => s + (x - mx) ** 2, 0);
    trend = my > 0 && den > 0 ? xs.reduce((s, x, i) => s + (x - mx) * (ys[i] - my), 0) / den / my : 0;
  }
  let lastYear = -1;
  if (t + 1 - 52 >= 0) {
    let s = 0;
    for (let k = 1; k <= h; k++) s += W[t + k - 52]?.qty_kg ?? 0;
    lastYear = s / (scale * h);
  }
  const decl = fs.declared?.volume_kg && fs.declared.frequency ? (fs.declared.volume_kg * 7) / (DECLARED_INTERVAL_DAYS[fs.declared.frequency] ?? 30) / scale : -1;
  const x = [
    h,
    q(t),
    q(t - 1),
    q(t - 2),
    q(t - 3),
    mean(win(4).map((x) => x.qty_kg)) / scale,
    mean(r12),
    sd(r12),
    dep(4),
    dep(12) / 12,
    last >= 0 ? t - last : 99,
    gs.length ? quantile(gs, 0.5) : -1,
    gaps.length >= 2 && mean(gaps) > 0 ? sd(gaps) / mean(gaps) : -1,
    Math.min(t + 1, 104),
    Math.sin((2 * Math.PI * woy) / 52),
    Math.cos((2 * Math.PI * woy) / 52),
    target.getUTCMonth() + 1,
    decl,
    clamp(trend, -0.3, 0.3),
    lastYear,
    crostonSBA(W.slice(0, t + 1).map((x) => x.qty_kg)) / scale,
    FAMILIES.indexOf(fs.material),
  ];
  return { x, scale };
}

export function cumTarget(fs: FlowSeries, t: number, h: number): number | null {
  if (t + h >= fs.weeks.length) return null;
  let s = 0;
  for (let k = 1; k <= h; k++) s += fs.weeks[t + k].qty_kg;
  return s;
}

export interface Dataset {
  X: number[][];
  y: number[]; // cible normalisée : cumul / (niveau × h)
  meta: { flowId: string; t: number; h: number; scale: number; target: number }[];
}

/** Jeu d'entraînement : origines t (au moins MIN_HISTORY semaines d'historique), horizons 1..12. */
export function buildDataset(flows: FlowSeries[], opts: { lastOrigin?: (fs: FlowSeries) => number; step?: number; horizons?: number[] } = {}): Dataset {
  const ds: Dataset = { X: [], y: [], meta: [] };
  const hs = opts.horizons ?? Array.from({ length: MAX_H }, (_, i) => i + 1);
  for (const fs of flows) {
    const lastO = opts.lastOrigin ? opts.lastOrigin(fs) : fs.weeks.length - 1;
    for (let t = MIN_HISTORY - 1; t <= lastO; t += opts.step ?? 1)
      for (const h of hs) {
        const tg = cumTarget(fs, t, h);
        if (tg == null) continue;
        const { x, scale } = featuresAt(fs, t, h);
        ds.X.push(x);
        ds.y.push(tg / (scale * h));
        ds.meta.push({ flowId: fs.id, t, h, scale, target: tg });
      }
  }
  return ds;
}

export interface MlModel {
  version: string;
  features: string[];
  q10: QuantileModel;
  q50: QuantileModel;
  q90: QuantileModel;
  trainedOn: { flows: number; rows: number };
  /** Élargissement des intervalles autour de la médiane, calibré hors échantillon (1 = aucun) : global ou par horizon (index h − 1). */
  widen?: number | number[];
}

export function trainMl(flows: FlowSeries[], version: string, opts: { lastOrigin?: (fs: FlowSeries) => number; params?: Partial<GbmParams>; step?: number } = {}): MlModel {
  const ds = buildDataset(flows, { lastOrigin: opts.lastOrigin, step: opts.step ?? 1 });
  const p = { ...DEFAULT_GBM, ...(opts.params ?? {}) };
  return {
    version,
    features: FEATURE_NAMES,
    q10: trainQuantile(ds.X, ds.y, 0.1, p),
    q50: trainQuantile(ds.X, ds.y, 0.5, p),
    q90: trainQuantile(ds.X, ds.y, 0.9, p),
    trainedOn: { flows: flows.length, rows: ds.X.length },
  };
}

/** Quantiles cumulés h = 1..H à l'origine t : triés (pas de croisement), croissants en h, jamais négatifs. */
export function predictMl(m: MlModel, fs: FlowSeries, t: number, H = MAX_H): (Quantiles & { h: number })[] {
  const out: (Quantiles & { h: number })[] = [];
  let prev = { p10: 0, p50: 0, p90: 0 };
  for (let h = 1; h <= H; h++) {
    const { x, scale } = featuresAt(fs, t, h);
    const k = scale * h;
    const v = [predictQuantile(m.q10, x), predictQuantile(m.q50, x), predictQuantile(m.q90, x)].map((r) => Math.max(0, r * k)).sort((a, b) => a - b);
    const w = Array.isArray(m.widen) ? (m.widen[h - 1] ?? m.widen.at(-1) ?? 1) : (m.widen ?? 1);
    if (w !== 1) {
      v[0] = Math.max(0, v[1] - w * (v[1] - v[0]));
      v[2] = v[1] + w * (v[2] - v[1]);
    }
    const cur = { p10: Math.max(prev.p10, v[0]), p50: Math.max(prev.p50, v[1]), p90: Math.max(prev.p90, v[2]) };
    cur.p50 = Math.max(cur.p50, cur.p10);
    cur.p90 = Math.max(cur.p90, cur.p50);
    out.push({ h, ...cur });
    prev = cur;
  }
  return out;
}

/** Score de validation (perte pinball moyenne des 3 quantiles, normalisée par le niveau du flux). */
export function scoreQuantiles(rows: { target: number; scale: number; q: Quantiles }[]): number {
  if (!rows.length) return Infinity;
  const y = rows.map((r) => r.target / r.scale);
  return (pinball(y, rows.map((r) => r.q.p10 / r.scale), 0.1) + pinball(y, rows.map((r) => r.q.p50 / r.scale), 0.5) + pinball(y, rows.map((r) => r.q.p90 / r.scale), 0.9)) / 3;
}
