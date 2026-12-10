/**
 * Interface unique de prévision (chantier L4) : adaptateurs « stats » (niveau 0) et « ml » (niveau 1).
 * Le niveau ML n'est utilisé pour un flux que s'il a assez d'historique ET s'il a battu le niveau 0 en
 * validation (choix enregistré à l'entraînement) ; sinon on retombe sur le niveau 0. Régularité, catégorie et
 * fenêtre du prochain dépôt viennent toujours du niveau 0 (formule publique, processus de renouvellement).
 */
import { predictMl, type FlowSeries, type MlModel } from "./ml";
import { seedOf } from "./rng";
import {
  FAMILY_PRIORS,
  STATS_MODEL_VERSION,
  detectAnomalies,
  fillWeeks,
  fitLevel0,
  regularity,
  simulateLevel0,
  summarize,
  type Anomaly,
  type Category,
  type Declared,
  type Factor,
  type Profile,
  type Quantiles,
  type WeekObs,
} from "./stats";

export interface ForecastInput {
  id: string;
  material: string;
  observations: WeekObs[];
  declared?: Declared | null;
  now: Date;
  horizon?: number;
}

export interface FlowForecast {
  level: "stats" | "ml" | "insuffisant";
  model_version: string;
  horizon_weeks: number;
  weekly: (Quantiles & { week: string })[];
  cumulative: (Quantiles & { h: number })[];
  next_deposit: { expected: string; from: string; to: string } | null;
  p_deposit: number[];
  regularity_score: number | null;
  category: Category;
  profile: Profile;
  factors: Factor[];
  n_observations: number;
  n_deposits: number;
  insufficient: boolean;
  anomalies: Anomaly[];
  /** Calcul descriptif seulement (score, catégorie, passé) : aucune prévision n'a été simulée. */
  descriptive?: boolean;
  stats: { monthlyP50Kg: number | null; trendPerWeek: number; specStability: number | null; conformity: number | null; nTransactions: number; lastDeposit: string | null; medianIntervalDays: number | null };
}

export interface ForecastEngine {
  name: "stats" | "ml";
  forecast(input: ForecastInput): FlowForecast;
}

export const DEFAULT_HORIZON = 12;

export function statsForecast(input: ForecastInput, opts: { minDeposits?: number; nSims?: number; describeOnly?: boolean } = {}): FlowForecast {
  const H = input.horizon ?? DEFAULT_HORIZON;
  const s = summarize(input.observations, input.now);
  const reg = regularity(s, { declared: input.declared, minDeposits: opts.minDeposits });
  const insufficient = reg.category === "insuffisant" || reg.category === "ponctuel";
  const base = {
    horizon_weeks: H,
    regularity_score: reg.score,
    category: reg.category,
    profile: reg.profile,
    factors: reg.factors,
    n_observations: s.weeks.length,
    n_deposits: s.nDeposits,
    anomalies: insufficient ? [] : detectAnomalies(s),
    stats: {
      monthlyP50Kg: null as number | null,
      trendPerWeek: s.trendPerWeek,
      specStability: s.specStability,
      conformity: s.conformity,
      nTransactions: s.nTransactions,
      lastDeposit: s.lastT ? new Date(s.lastT).toISOString().slice(0, 10) : null,
      medianIntervalDays: s.medianInterval,
    },
  };
  // « Données insuffisantes » plutôt qu'un chiffre trompeur (critère d'acceptation n° 3).
  if (insufficient) return { ...base, level: "insuffisant", model_version: STATS_MODEL_VERSION, weekly: [], cumulative: [], next_deposit: null, p_deposit: [], insufficient: true };
  // Économie de calcul (N1) : flux sans aucun utilisateur ayant droit aux prévisions → pas de simulation.
  if (opts.describeOnly) return { ...base, level: "stats", model_version: STATS_MODEL_VERSION, weekly: [], cumulative: [], next_deposit: null, p_deposit: [], insufficient: false, descriptive: true };
  const params = fitLevel0(s, FAMILY_PRIORS[input.material] ?? FAMILY_PRIORS.autre);
  const sim = simulateLevel0(params, s.lastT, input.now, H, { n: opts.nSims ?? 2000, seed: seedOf(input.id) });
  const c4 = sim.cumulative[Math.min(3, sim.cumulative.length - 1)];
  base.stats.monthlyP50Kg = c4 ? (c4.p50 * 52) / 12 / 4 : null;
  return { ...base, level: "stats", model_version: STATS_MODEL_VERSION, weekly: sim.weekly, cumulative: sim.cumulative, next_deposit: sim.nextDeposit, p_deposit: sim.pDeposit, insufficient: false };
}

export const statsEngine: ForecastEngine = { name: "stats", forecast: (i) => statsForecast(i) };

/** Adaptateur ML : quantités cumulées du modèle, le reste du niveau 0. */
export function mlEngine(model: MlModel): ForecastEngine {
  return {
    name: "ml",
    forecast(input) {
      const st = statsForecast(input);
      if (st.insufficient) return st;
      const fs: FlowSeries = { id: input.id, material: input.material, weeks: fillWeeks(input.observations, input.now), declared: input.declared };
      const cum = predictMl(model, fs, fs.weeks.length - 1, st.horizon_weeks);
      // Semaines : médiane = écart des cumuls ; fourchette = celle du niveau 0, remise à l'échelle du ML.
      const ratio = (st.cumulative.at(-1)?.p50 ?? 0) > 0 ? (cum.at(-1)!.p50 / st.cumulative.at(-1)!.p50) : 1;
      const weekly = st.weekly.map((w, i) => {
        const p50 = Math.max(0, cum[i].p50 - (i ? cum[i - 1].p50 : 0));
        return { week: w.week, p10: Math.min(p50, w.p10 * ratio), p50, p90: Math.max(p50, w.p90 * ratio) };
      });
      const c4 = cum[Math.min(3, cum.length - 1)];
      return { ...st, level: "ml", model_version: model.version, cumulative: cum, weekly, stats: { ...st.stats, monthlyP50Kg: c4 ? (c4.p50 * 52) / 12 / 4 : null } };
    },
  };
}

/** Seuils d'activation du ML pour un flux (configurables : ml_min_weeks, ml_min_deposits). */
export function mlEligible(input: { observations: WeekObs[]; now: Date }, th: { minWeeks: number; minDeposits: number }): boolean {
  const w = fillWeeks(input.observations, input.now);
  const deposits = w.reduce((s, x) => s + x.deposits, 0);
  return w.length >= th.minWeeks && deposits >= th.minDeposits;
}
