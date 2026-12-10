/**
 * Niveau 0 — statistiques transparentes (chantier L3), disponibles dès 2 dépôts.
 * - Intervalles entre dépôts, régularité, volumes, tendance, retard.
 * - Score de régularité 0–100 à formule publique (REGULARITY_WEIGHTS) et catégories.
 * - Prévision par processus de renouvellement : intervalle log-normal, quantité par dépôt log-normale, paramètres
 *   rapprochés d'une moyenne de la famille quand il y a peu de points (estimation bayésienne simple), fourchettes
 *   P10/P50/P90 par simulation de Monte-Carlo à graine fixe. Croston/SBA sert de contrôle et de référence.
 */
import { Rng, clamp, mean, quantile, sd } from "./rng";

export const DAY = 86400_000;

export interface WeekObs {
  week: string; // lundi, AAAA-MM-JJ
  deposits: number;
  qty_kg: number;
  disputes?: number;
  conform?: number;
  spec_changed?: boolean;
}

export interface FamilyPrior {
  intervalDays: number;
  qtyKg: number;
}

export interface Declared {
  frequency?: "hebdomadaire" | "bimensuel" | "mensuel" | "trimestriel" | "irregulier";
  volume_kg?: number;
  weekdays?: number[];
}

export const DECLARED_INTERVAL_DAYS: Record<string, number> = { hebdomadaire: 7, bimensuel: 14, mensuel: 30, trimestriel: 91 };

/** Priors prudents par famille (ordres de grandeur pour l'ajustement bayésien, pas des données réelles) — À VALIDER. */
export const FAMILY_PRIORS: Record<string, FamilyPrior> = {
  acier: { intervalDays: 21, qtyKg: 900 },
  inox: { intervalDays: 28, qtyKg: 400 },
  aluminium: { intervalDays: 28, qtyKg: 350 },
  cuivre_laiton: { intervalDays: 35, qtyKg: 150 },
  bois: { intervalDays: 21, qtyKg: 700 },
  plastique: { intervalDays: 28, qtyKg: 300 },
  autre: { intervalDays: 35, qtyKg: 300 },
};

export const weekStart = (d: Date) => {
  const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dow = (x.getUTCDay() + 6) % 7;
  return new Date(x.getTime() - dow * DAY);
};
export const isoDay = (d: Date) => d.toISOString().slice(0, 10);
export const addDays = (d: Date, n: number) => new Date(d.getTime() + n * DAY);

/** Complète les semaines manquantes (0 dépôt) entre la première observation et `now`. */
export function fillWeeks(obs: WeekObs[], now: Date): WeekObs[] {
  if (!obs.length) return [];
  const by = new Map(obs.map((o) => [o.week, o]));
  const out: WeekObs[] = [];
  const end = weekStart(now).getTime();
  for (let t = new Date(`${[...by.keys()].sort()[0]}T00:00:00Z`).getTime(); t <= end; t += 7 * DAY) {
    const k = isoDay(new Date(t));
    out.push(by.get(k) ?? { week: k, deposits: 0, qty_kg: 0 });
  }
  return out;
}

export interface Summary {
  weeks: WeekObs[];
  events: { t: number; qty: number }[];
  intervals: number[]; // jours
  nDeposits: number;
  firstT: number | null;
  lastT: number | null;
  ageWeeks: number;
  medianInterval: number | null;
  meanInterval: number | null;
  cvInterval: number | null;
  meanQty: number | null;
  cvQty: number | null;
  trendPerWeek: number; // variation relative par semaine de la quantité hebdomadaire (régression sur 26 semaines)
  daysSinceLast: number | null;
  lateDays: number | null;
  specStability: number | null;
  conformity: number | null;
  nTransactions: number;
}

/**
 * Tendance relative par semaine : pente des sommes par blocs de 4 semaines sur les 52 dernières semaines
 * (moindres carrés), divisée par la moyenne. Les blocs lissent les séries « en pics » (flux mensuels).
 */
export function trendOf(qty: number[]): number {
  const recent = qty.slice(-52);
  const nb = Math.floor(recent.length / 4);
  if (nb < 4) return 0;
  const blocks = Array.from({ length: nb }, (_, i) => recent.slice(recent.length - (nb - i) * 4, recent.length - (nb - i - 1) * 4).reduce((a, b) => a + b, 0));
  const xs = blocks.map((_, i) => i);
  const mx = mean(xs);
  const my = mean(blocks);
  const den = xs.reduce((a, x) => a + (x - mx) ** 2, 0);
  if (my <= 0 || den <= 0) return 0;
  const slope = xs.reduce((a, x, i) => a + (x - mx) * (blocks[i] - my), 0) / den;
  return slope / my / 4;
}

/** Dépôts reconstitués à partir de la série hebdomadaire (k dépôts répartis dans la semaine). */
export function summarize(raw: WeekObs[], now: Date): Summary {
  const weeks = fillWeeks(raw, now);
  const events: { t: number; qty: number }[] = [];
  for (const w of weeks) {
    if (w.deposits <= 0) continue;
    const t0 = new Date(`${w.week}T00:00:00Z`).getTime();
    for (let i = 0; i < w.deposits; i++) events.push({ t: t0 + (1 + (i * 5) / w.deposits) * DAY, qty: w.qty_kg / w.deposits });
  }
  const intervals = events.slice(1).map((e, i) => (e.t - events[i].t) / DAY);
  const qtys = events.map((e) => e.qty).filter((q) => q > 0);
  const sorted = [...intervals].sort((a, b) => a - b);
  const mi = intervals.length ? mean(intervals) : null;
  const mq = qtys.length ? mean(qtys) : null;
  const lastT = events.length ? events[events.length - 1].t : null;
  const firstT = events.length ? events[0].t : null;
  const trend = trendOf(weeks.map((w) => w.qty_kg));
  const depWeeks = weeks.filter((w) => w.deposits > 0);
  const tx = weeks.reduce((s, w) => s + (w.conform ?? 0) + (w.disputes ?? 0), 0);
  const med = sorted.length ? quantile(sorted, 0.5) : null;
  const since = lastT != null ? (now.getTime() - lastT) / DAY : null;
  return {
    weeks,
    events,
    intervals,
    nDeposits: events.length,
    firstT,
    lastT,
    ageWeeks: firstT != null ? (now.getTime() - firstT) / (7 * DAY) : 0,
    medianInterval: med,
    meanInterval: mi,
    cvInterval: intervals.length >= 2 && mi ? sd(intervals) / mi : null,
    meanQty: mq,
    cvQty: qtys.length >= 2 && mq ? sd(qtys) / mq : null,
    trendPerWeek: clamp(trend, -0.2, 0.2),
    daysSinceLast: since,
    lateDays: since != null && med != null ? since - med : null,
    specStability: depWeeks.length ? 1 - depWeeks.filter((w) => w.spec_changed).length / depWeeks.length : null,
    conformity: tx > 0 ? weeks.reduce((s, w) => s + (w.conform ?? 0), 0) / tx : null,
    nTransactions: tx,
  };
}

// ---------------------------------------------------------------------------------------------
// Score de régularité (formule publique, affichée par « Comment est calculé ce score ? »)
// ---------------------------------------------------------------------------------------------
export const REGULARITY_WEIGHTS = { intervals: 35, volumes: 20, punctuality: 15, age: 10, spec: 10, conformity: 10 } as const;
export type Category = "tres_regulier" | "regulier" | "irregulier" | "ponctuel" | "insuffisant";
export const CATEGORY_LABELS: Record<Category, string> = {
  tres_regulier: "Très régulier",
  regulier: "Régulier",
  irregulier: "Irrégulier",
  ponctuel: "Ponctuel",
  insuffisant: "Données insuffisantes",
};
export type Profile = "hebdomadaire" | "bimensuel" | "mensuel" | "saisonnier" | "declin" | "croissance" | "erratique" | "ponctuel" | "inconnu";
export const PROFILE_LABELS: Record<Profile, string> = {
  hebdomadaire: "Hebdomadaire stable",
  bimensuel: "Toutes les deux semaines",
  mensuel: "Mensuel",
  saisonnier: "Saisonnier",
  declin: "En baisse",
  croissance: "En hausse",
  erratique: "Erratique",
  ponctuel: "Ponctuel",
  inconnu: "À déterminer",
};

export interface Factor {
  key: keyof typeof REGULARITY_WEIGHTS;
  label: string;
  value: number; // 0..1
  weight: number;
  explain: string;
}

export function regularity(s: Summary, opts: { declared?: Declared | null; minDeposits?: number } = {}): { score: number | null; category: Category; profile: Profile; factors: Factor[] } {
  const minDep = opts.minDeposits ?? 2;
  const profile = detectProfile(s);
  if (s.nDeposits < minDep) return { score: null, category: s.nDeposits === 1 && s.ageWeeks >= 12 ? "ponctuel" : "insuffisant", profile, factors: [] };
  const declaredInterval = opts.declared?.frequency ? DECLARED_INTERVAL_DAYS[opts.declared.frequency] : undefined;
  const ref = declaredInterval ?? s.medianInterval ?? 0;
  const tol = Math.max(7, ref * 0.25);
  const punctual = s.intervals.length ? s.intervals.filter((i) => Math.abs(i - ref) <= tol).length / s.intervals.length : 0;
  // Flux déclaré : on compare aussi au rythme et au volume annoncés par le vendeur (équité : un flux ponctuel
  // déclaré comme tel n'est pas pénalisé ; un flux annoncé hebdomadaire mais mensuel dans les faits, si).
  const cvI = s.cvInterval == null ? 0.5 : clamp(1 - s.cvInterval, 0, 1);
  const cvQ = s.cvQty == null ? 0.5 : clamp(1 - s.cvQty, 0, 1);
  const declVol = opts.declared?.volume_kg;
  const intervalValue = declaredInterval && s.medianInterval != null ? Math.min(cvI, clamp(1 - Math.abs(s.medianInterval - declaredInterval) / declaredInterval, 0, 1)) : cvI;
  const volumeValue = declVol && s.meanQty != null ? Math.min(cvQ, clamp(1 - Math.abs(s.meanQty - declVol) / declVol, 0, 1)) : cvQ;
  const f: Factor[] = [
    {
      key: "intervals",
      label: declaredInterval ? "Régularité des intervalles (et écart au rythme déclaré)" : "Régularité des intervalles",
      value: intervalValue,
      weight: REGULARITY_WEIGHTS.intervals,
      explain: "Plus les intervalles entre dépôts se ressemblent (et sont proches du rythme déclaré), plus le score est élevé.",
    },
    {
      key: "volumes",
      label: declVol ? "Constance des volumes (et écart au volume déclaré)" : "Constance des volumes",
      value: volumeValue,
      weight: REGULARITY_WEIGHTS.volumes,
      explain: "Quantités par dépôt proches les unes des autres (et du volume déclaré).",
    },
    {
      key: "punctuality",
      label: declaredInterval ? "Ponctualité par rapport au rythme déclaré" : "Ponctualité",
      value: punctual,
      weight: REGULARITY_WEIGHTS.punctuality,
      explain: declaredInterval ? "Part des dépôts arrivés au rythme que le vendeur a déclaré." : "Part des dépôts arrivés au rythme habituel du flux.",
    },
    { key: "age", label: "Ancienneté", value: clamp(s.ageWeeks / 26, 0, 1), weight: REGULARITY_WEIGHTS.age, explain: "Un historique de 6 mois ou plus donne la note maximale." },
    { key: "spec", label: "Stabilité de la fiche", value: s.specStability ?? 1, weight: REGULARITY_WEIGHTS.spec, explain: "Même nuance et même spécification d'un dépôt à l'autre." },
    { key: "conformity", label: "Lots conformes, sans litige", value: s.conformity ?? 0.75, weight: REGULARITY_WEIGHTS.conformity, explain: "Part des ventes sans litige (valeur neutre de 75 % sans vente)." },
  ];
  const score = Math.round(f.reduce((x, k) => x + k.value * k.weight, 0));
  // Un flux ponctuel n'est pas « mauvais » : c'est une catégorie, pas une note.
  const category: Category = profile === "ponctuel" ? "ponctuel" : score >= 75 ? "tres_regulier" : score >= 55 ? "regulier" : "irregulier";
  return { score, category, profile, factors: f };
}

function detectProfile(s: Summary): Profile {
  if (s.nDeposits <= 1) return s.ageWeeks >= 12 ? "ponctuel" : "inconnu";
  if ((s.meanInterval ?? 0) > 75 || (s.nDeposits <= 2 && s.ageWeeks > 26)) return "ponctuel";
  if (s.ageWeeks >= 52) {
    const off = s.weeks.filter((w) => {
      const d = new Date(`${w.week}T00:00:00Z`);
      const m = d.getUTCMonth();
      return m === 6 || m === 7 || (m === 11 && d.getUTCDate() >= 18);
    });
    const on = s.weeks.filter((w) => !off.includes(w));
    const a = mean(off.map((w) => w.qty_kg));
    const b = mean(on.map((w) => w.qty_kg));
    if (b > 0 && a / b < 0.45) return "saisonnier";
  }
  // Erratique avant tendance : sur un flux erratique, une pente n'a pas de sens.
  if ((s.cvInterval ?? 0) > 0.8) return "erratique";
  // ±1 % par semaine ≈ ±50 % sur un an.
  if (s.trendPerWeek <= -0.01) return "declin";
  if (s.trendPerWeek >= 0.01) return "croissance";
  const m = s.medianInterval ?? 0;
  if (m <= 10) return "hebdomadaire";
  if (m <= 20) return "bimensuel";
  return "mensuel";
}

// ---------------------------------------------------------------------------------------------
// Prévision niveau 0
// ---------------------------------------------------------------------------------------------
export interface Level0Params {
  muI: number; // log-intervalle (jours)
  sI: number;
  muQ: number; // log-quantité par dépôt (kg)
  sQ: number;
  trendPerWeek: number;
}

/** Ajustement bayésien simple : moyenne et dispersion pondérées avec k pseudo-observations de la famille. */
export function fitLevel0(s: Summary, prior: FamilyPrior, k = 3): Level0Params {
  const li = s.intervals.filter((x) => x > 0).map(Math.log);
  const lq = s.events.map((e) => e.qty).filter((x) => x > 0).map(Math.log);
  const m0i = Math.log(prior.intervalDays);
  const m0q = Math.log(prior.qtyKg);
  const s0 = 0.6;
  const n1 = li.length;
  const n2 = lq.length;
  const muI = (n1 * (n1 ? mean(li) : 0) + k * m0i) / (n1 + k);
  const muQ = (n2 * (n2 ? mean(lq) : 0) + k * m0q) / (n2 + k);
  const sI = Math.max(0.12, Math.sqrt((Math.max(0, n1 - 1) * sd(li) ** 2 + k * s0 ** 2) / (Math.max(0, n1 - 1) + k)));
  const sQ = Math.max(0.1, Math.sqrt((Math.max(0, n2 - 1) * sd(lq) ** 2 + k * s0 ** 2) / (Math.max(0, n2 - 1) + k)));
  // Tendance amortie de moitié, plafonnée : on évite d'extrapoler une hausse ou une baisse de court terme.
  return { muI, sI, muQ, sQ, trendPerWeek: clamp(s.trendPerWeek * 0.5, -0.03, 0.03) };
}

export interface Quantiles {
  p10: number;
  p50: number;
  p90: number;
}
export interface Simulation {
  weekly: (Quantiles & { week: string })[];
  cumulative: (Quantiles & { h: number })[];
  nextDeposit: { expected: string; from: string; to: string } | null;
  /** Probabilité d'au moins un dépôt dans la semaine (calendrier des prochains dépôts). */
  pDeposit: number[];
}

/** Simulation d'un processus de renouvellement (Monte-Carlo, graine fixe). */
export function simulateLevel0(p: Level0Params, lastT: number | null, now: Date, horizonWeeks: number, opts: { n?: number; seed: number }): Simulation {
  const n = opts.n ?? 2000;
  const rng = new Rng(opts.seed);
  const start = weekStart(now).getTime() + 7 * DAY; // semaine suivante
  const nowT = now.getTime();
  const weekly: number[][] = Array.from({ length: horizonWeeks }, () => []);
  const firsts: number[] = [];
  const hits = new Array(horizonWeeks).fill(0);
  const end = start + horizonWeeks * 7 * DAY;
  for (let sim = 0; sim < n; sim++) {
    // Incertitude sur les paramètres : moyenne des log tirée autour de l'estimation.
    const muI = p.muI + 0.15 * rng.normal();
    const muQ = p.muQ + 0.15 * rng.normal();
    const tot = new Array(horizonWeeks).fill(0);
    let t: number;
    const elapsed = lastT != null ? (nowT - lastT) / DAY : 0;
    // Premier intervalle conditionné au temps déjà écoulé depuis le dernier dépôt.
    let first = 0;
    for (let tries = 0; tries < 40; tries++) {
      first = rng.lognormal(muI, p.sI);
      if (first > elapsed) break;
    }
    if (first <= elapsed) first = elapsed + rng.lognormal(muI, p.sI) * 0.5;
    t = (lastT ?? nowT) + first * DAY;
    firsts.push(t);
    let guard = 0;
    while (t < end && guard++ < 400) {
      if (t >= start) {
        const w = Math.floor((t - start) / (7 * DAY));
        const q = rng.lognormal(muQ + Math.log1p(p.trendPerWeek) * (w + 1), p.sQ);
        tot[w] += q;
      }
      t += rng.lognormal(muI, p.sI) * DAY;
    }
    for (let w = 0; w < horizonWeeks; w++) {
      weekly[w].push(tot[w]);
      if (tot[w] > 0) hits[w]++;
    }
  }
  const qs = (a: number[]): Quantiles => {
    const s = [...a].sort((x, y) => x - y);
    return { p10: quantile(s, 0.1), p50: quantile(s, 0.5), p90: quantile(s, 0.9) };
  };
  const cum: number[][] = Array.from({ length: horizonWeeks }, () => []);
  for (let sim = 0; sim < n; sim++) {
    let c = 0;
    for (let w = 0; w < horizonWeeks; w++) {
      c += weekly[w][sim];
      cum[w].push(c);
    }
  }
  const fs = [...firsts].sort((a, b) => a - b);
  return {
    weekly: weekly.map((a, w) => ({ week: isoDay(new Date(start + w * 7 * DAY)), ...qs(a) })),
    cumulative: cum.map((a, w) => ({ h: w + 1, ...qs(a) })),
    nextDeposit: fs.length ? { expected: isoDay(new Date(quantile(fs, 0.5))), from: isoDay(new Date(quantile(fs, 0.1))), to: isoDay(new Date(quantile(fs, 0.9))) } : null,
    pDeposit: hits.map((h) => h / n),
  };
}

/** Croston / SBA : référence pour séries intermittentes (quantité moyenne attendue par semaine). */
export function crostonSBA(series: number[], alpha = 0.15): number {
  let z: number | null = null;
  let pInt: number | null = null;
  let q = 1;
  for (const y of series) {
    if (y > 0) {
      z = z == null ? y : z + alpha * (y - z);
      pInt = pInt == null ? q : pInt + alpha * (q - pInt);
      q = 1;
    } else q++;
  }
  if (z == null || pInt == null) return 0;
  return (1 - alpha / 2) * (z / pInt);
}

export interface Anomaly {
  kind: "depot_manquant" | "baisse_brutale" | "changement_fiche";
  message: string;
}

export function detectAnomalies(s: Summary): Anomaly[] {
  const out: Anomaly[] = [];
  if (s.intervals.length >= 2 && s.daysSinceLast != null && s.medianInterval != null) {
    const spread = Math.max(7, (s.cvInterval ?? 0.5) * s.medianInterval * 1.5);
    if (s.daysSinceLast > s.medianInterval + spread) out.push({ kind: "depot_manquant", message: `Aucun dépôt depuis ${Math.round(s.daysSinceLast)} jours (rythme habituel : environ ${Math.round(s.medianInterval)} jours).` });
  }
  const w = s.weeks;
  if (w.length >= 16) {
    const last = mean(w.slice(-8).map((x) => x.qty_kg));
    const before = mean(w.slice(-24, -8).map((x) => x.qty_kg));
    if (before > 0 && last / before < 0.35) out.push({ kind: "baisse_brutale", message: "Volumes des 8 dernières semaines nettement inférieurs à la période précédente." });
  }
  if (w.slice(-8).some((x) => x.spec_changed)) out.push({ kind: "changement_fiche", message: "La spécification des derniers dépôts a changé (nuance ou dimensions)." });
  return out;
}

export const STATS_MODEL_VERSION = "stats-v1";
