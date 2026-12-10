/**
 * Évaluation par origine glissante (rolling-origin backtest, chantier L7) : à chaque origine de test, chaque
 * méthode ne voit que le passé ; le modèle ML est entraîné sur des origines strictement antérieures à la
 * période de test. Comparaison ML / niveau 0 / références naïves (« même intervalle que le précédent »,
 * « même période l'an dernier ») ; métriques : MAE de la médiane, perte pinball, couverture réelle P10–P90, biais.
 * Utilisé par l'entraînement en production (choix ML ou statistiques par flux) et par `npm run ml:eval`.
 */
import { pinball } from "./gbm";
import { predictMl, trainMl, MIN_HISTORY, type FlowSeries, type MlModel } from "./ml";
import { statsForecast } from "./engine";
import { DAY, type Quantiles } from "./stats";

export type Method = "naive_intervalle" | "naive_an_dernier" | "stats" | "ml";
export const METHOD_LABELS: Record<Method, string> = {
  naive_intervalle: "Référence naïve « même intervalle »",
  naive_an_dernier: "Référence naïve « même période l'an dernier »",
  stats: "Niveau 0 (statistiques)",
  ml: "Niveau 1 (ML)",
};

export interface EvalRow {
  flowId: string;
  t: number;
  h: number;
  actual: number;
  scale: number;
  q: Partial<Record<Method, Quantiles>>;
}

export interface Metrics {
  n: number;
  mae: number; // kg
  relMae: number; // MAE / moyenne réalisée
  pinball: number; // normalisée par le niveau du flux
  coverage80: number | null; // part des réalisations dans [P10, P90] (null pour une méthode ponctuelle)
  bias: number; // (moyenne P50 − moyenne réalisée) / moyenne réalisée
}

const point = (v: number): Quantiles => ({ p10: v, p50: v, p90: v });

function naiveInterval(fs: FlowSeries, t: number, h: number): Quantiles | undefined {
  const dep: number[] = [];
  for (let i = 0; i <= t; i++) if (fs.weeks[i].deposits > 0) dep.push(i);
  if (dep.length < 2) return undefined;
  const last = dep[dep.length - 1];
  const gap = last - dep[dep.length - 2];
  const qLast = fs.weeks[last].qty_kg;
  let n = 0;
  for (let k = last + gap; k <= t + h; k += gap) if (k > t) n++;
  return point(n * qLast);
}

function naiveLastYear(fs: FlowSeries, t: number, h: number): Quantiles | undefined {
  if (t + 1 - 52 < 0) return undefined;
  let s = 0;
  for (let k = 1; k <= h; k++) s += fs.weeks[t + k - 52]?.qty_kg ?? 0;
  return point(s);
}

const originDate = (fs: FlowSeries, t: number) => new Date(new Date(`${fs.weeks[t].week}T00:00:00Z`).getTime() + 6 * DAY + 12 * 3600_000);

export interface BacktestOptions {
  testWeeks: number; // nombre d'origines de test (les plus récentes)
  horizons: number[];
  nSims?: number;
  model?: MlModel | null; // fourni : pas d'entraînement ; null : pas de ML
  trainParams?: Parameters<typeof trainMl>[2];
}

export function backtest(flows: FlowSeries[], o: BacktestOptions): { rows: EvalRow[]; model: MlModel | null } {
  const Hmax = Math.max(...o.horizons);
  // Origines de test : les `testWeeks` dernières origines ayant au moins une cible observée.
  const firstTest = (fs: FlowSeries) => fs.weeks.length - 1 - Hmax - o.testWeeks + 1;
  const model =
    o.model !== undefined
      ? o.model
      : trainMl(flows, "backtest", { ...(o.trainParams ?? {}), lastOrigin: (fs) => firstTest(fs) - Hmax - 1 });
  const rows: EvalRow[] = [];
  for (const fs of flows) {
    const start = Math.max(MIN_HISTORY - 1, firstTest(fs));
    for (let t = start; t < fs.weeks.length - 1; t++) {
      const now = originDate(fs, t);
      const st = statsForecast({ id: fs.id, material: fs.material, observations: fs.weeks.slice(0, t + 1), declared: fs.declared, now, horizon: Hmax }, { nSims: o.nSims ?? 400 });
      if (st.insufficient) continue;
      const ml = model ? predictMl(model, fs, t, Hmax) : null;
      let scale = 0;
      for (let i = Math.max(0, t - 25); i <= t; i++) scale += fs.weeks[i].qty_kg;
      scale = Math.max(1, scale / Math.min(26, t + 1));
      for (const h of o.horizons) {
        if (t + h >= fs.weeks.length) continue;
        let actual = 0;
        for (let k = 1; k <= h; k++) actual += fs.weeks[t + k].qty_kg;
        rows.push({
          flowId: fs.id,
          t,
          h,
          actual,
          scale: scale * h,
          q: {
            naive_intervalle: naiveInterval(fs, t, h),
            naive_an_dernier: naiveLastYear(fs, t, h),
            stats: st.cumulative[h - 1],
            ...(ml ? { ml: ml[h - 1] } : {}),
          },
        });
      }
    }
  }
  return { rows, model };
}

export function metrics(rows: EvalRow[], m: Method): Metrics | null {
  const r = rows.filter((x) => x.q[m]);
  if (!r.length) return null;
  const y = r.map((x) => x.actual);
  const p50 = r.map((x) => x.q[m]!.p50);
  const meanY = y.reduce((s, v) => s + v, 0) / y.length || 1;
  const mae = r.reduce((s, x) => s + Math.abs(x.q[m]!.p50 - x.actual), 0) / r.length;
  const isPoint = r.every((x) => x.q[m]!.p10 === x.q[m]!.p90);
  const yn = r.map((x) => x.actual / x.scale);
  const pb =
    (pinball(yn, r.map((x) => x.q[m]!.p10 / x.scale), 0.1) + pinball(yn, r.map((x) => x.q[m]!.p50 / x.scale), 0.5) + pinball(yn, r.map((x) => x.q[m]!.p90 / x.scale), 0.9)) / 3;
  return {
    n: r.length,
    mae,
    relMae: mae / meanY,
    pinball: pb,
    coverage80: isPoint ? null : r.filter((x) => x.actual >= x.q[m]!.p10 && x.actual <= x.q[m]!.p90).length / r.length,
    bias: (p50.reduce((s, v) => s + v, 0) / p50.length - meanY) / meanY,
  };
}

/** Choix par flux : ML seulement s'il bat le niveau 0 (perte pinball) sur les origines de validation du flux. */
export function perFlowChoice(rows: EvalRow[]): Record<string, { stats: number; ml: number | null; use: "stats" | "ml" }> {
  const out: Record<string, { stats: number; ml: number | null; use: "stats" | "ml" }> = {};
  for (const id of new Set(rows.map((r) => r.flowId))) {
    const fr = rows.filter((r) => r.flowId === id);
    const s = metrics(fr, "stats")?.pinball ?? Infinity;
    const m = metrics(fr, "ml")?.pinball ?? null;
    out[id] = { stats: s, ml: m, use: m != null && m < s ? "ml" : "stats" };
  }
  return out;
}
