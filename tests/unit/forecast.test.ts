import { describe, expect, it } from "vitest";
import { generateAll, generateFlow, SYNTH_FLOWS } from "@/lib/forecast/synthetic";
import { mlEligible, mlEngine, statsForecast } from "@/lib/forecast/engine";
import { regularity, summarize, crostonSBA, fillWeeks, type WeekObs } from "@/lib/forecast/stats";
import { estimateCapturableShare, fmtQty, invQuantile, recommend, simulateCoverage, type CoverageFlow } from "@/lib/forecast/coverage";
import { buyerFlowView, volumeBucket, type FlowFacts } from "@/lib/forecast/privacy";
import { trainMl } from "@/lib/forecast/ml";
import { pinball, trainQuantile, predictQuantile } from "@/lib/forecast/gbm";
import { Rng } from "@/lib/forecast/rng";

const now = new Date("2026-12-10T12:00:00Z");
const flows = generateAll(now, now);
const byKey = (k: string) => flows.find((f) => f.spec.code === k)!;
const fc = (k: string) => {
  const f = byKey(k);
  return statsForecast({ id: k, material: f.spec.material, observations: f.weeks, declared: f.spec.declared, now }, { nSims: 800 });
};

describe("Score de régularité (formule publique)", () => {
  it("hebdomadaire stable : très régulier ; erratique : irrégulier ; un seul dépôt ancien : ponctuel", () => {
    expect(fc("s235-hebdo").category).toBe("tres_regulier");
    expect(fc("pp-erratique").category).toBe("irregulier");
    expect(fc("316-ponctuel").category).toBe("ponctuel");
    expect(fc("s235-hebdo").regularity_score!).toBeGreaterThan(fc("pp-erratique").regularity_score!);
  });
  it("flux déclaré mais non tenu : comparé à la déclaration, donc pénalisé ; sans déclaration, moins sévère", () => {
    const f = byKey("mdf-declare");
    const withDecl = regularity(summarize(f.weeks, now), { declared: f.spec.declared });
    const without = regularity(summarize(f.weeks, now), {});
    expect(withDecl.score!).toBeLessThan(without.score!);
    expect(withDecl.category).toBe("irregulier");
  });
  it("poids des facteurs = 100 et facteurs entre 0 et 1", () => {
    const r = regularity(summarize(byKey("chene-hebdo").weeks, now));
    expect(r.factors.reduce((s, f) => s + f.weight, 0)).toBe(100);
    expect(r.factors.every((f) => f.value >= 0 && f.value <= 1)).toBe(true);
  });
  it("moins de 2 dépôts récents : données insuffisantes", () => {
    const w: WeekObs[] = [{ week: "2026-11-30", deposits: 1, qty_kg: 500 }];
    expect(regularity(summarize(w, now)).category).toBe("insuffisant");
  });
});

describe("Prévision niveau 0", () => {
  it("formes, P10 ≤ P50 ≤ P90, valeurs positives, cumul croissant", () => {
    const f = fc("6060-bimensuel");
    expect(f.weekly).toHaveLength(12);
    expect(f.cumulative).toHaveLength(12);
    for (const q of [...f.weekly, ...f.cumulative]) {
      expect(q.p10).toBeGreaterThanOrEqual(0);
      expect(q.p10).toBeLessThanOrEqual(q.p50);
      expect(q.p50).toBeLessThanOrEqual(q.p90);
    }
    for (let i = 1; i < 12; i++) expect(f.cumulative[i].p50).toBeGreaterThanOrEqual(f.cumulative[i - 1].p50);
    expect(f.next_deposit!.from <= f.next_deposit!.to).toBe(true);
  });
  it("ordre de grandeur : un flux de ~1,8 t / semaine prévoit ~7 t sur 4 semaines", () => {
    const c4 = fc("s235-hebdo").cumulative[3];
    expect(c4.p50).toBeGreaterThan(5000);
    expect(c4.p50).toBeLessThan(9500);
  });
  it("flux ponctuel : aucune prévision chiffrée, « données insuffisantes »", () => {
    const f = fc("316-ponctuel");
    expect(f.insufficient).toBe(true);
    expect(f.cumulative).toEqual([]);
  });
  it("reproductible : mêmes données, même graine → même prévision", () => {
    expect(fc("pehd-bimensuel").cumulative).toEqual(fc("pehd-bimensuel").cumulative);
    expect(generateFlow(SYNTH_FLOWS[0], now, now)).toEqual(generateFlow(SYNTH_FLOWS[0], now, now));
  });
  it("prolonger la démo ne réécrit pas le passé", () => {
    const later = new Date(now.getTime() + 21 * 86400_000);
    const a = generateFlow(SYNTH_FLOWS[0], now, now);
    const b = generateFlow(SYNTH_FLOWS[0], now, later);
    expect(b.slice(0, a.length)).toEqual(a);
    expect(b.length).toBeGreaterThan(a.length);
  });
  it("Croston/SBA : série vide → 0 ; série régulière → proche de la moyenne", () => {
    expect(crostonSBA([0, 0, 0])).toBe(0);
    expect(crostonSBA(Array(30).fill(100))).toBeGreaterThan(80);
  });
});

describe("Seuils d'activation du ML", () => {
  it("≥ 12 semaines et ≥ 6 dépôts", () => {
    const w = fillWeeks([{ week: "2026-10-26", deposits: 1, qty_kg: 100 }], now);
    expect(mlEligible({ observations: w, now }, { minWeeks: 12, minDeposits: 6 })).toBe(false);
    expect(mlEligible({ observations: byKey("s235-hebdo").weeks, now }, { minWeeks: 12, minDeposits: 6 })).toBe(true);
  });
  it("régression quantile : P10 < P50 < P90 et perte pinball plus faible que la constante", () => {
    const rng = new Rng(1);
    const X = Array.from({ length: 600 }, () => [rng.next() * 10]);
    const y = X.map(([x]) => x * 2 + rng.normal());
    const m50 = trainQuantile(X, y, 0.5, { nTrees: 60, depth: 2, lr: 0.1, minLeaf: 20, subsample: 0.8, bins: 32, seed: 1 });
    const pred = X.map((x) => predictQuantile(m50, x));
    const med = [...y].sort((a, b) => a - b)[300];
    expect(pinball(y, pred, 0.5)).toBeLessThan(pinball(y, y.map(() => med), 0.5) / 2);
  });
  it("adaptateur ML : quantiles cumulés triés, croissants et positifs ; flux insuffisant inchangé", () => {
    const series = flows.map((f) => ({ id: f.spec.code, material: f.spec.material, weeks: fillWeeks(f.weeks, now), declared: f.spec.declared }));
    const model = trainMl(series, "test", { step: 3, params: { nTrees: 30 } });
    const f = byKey("s235-hebdo");
    const out = mlEngine(model).forecast({ id: "s235-hebdo", material: "acier", observations: f.weeks, now });
    expect(out.level).toBe("ml");
    for (let i = 0; i < out.cumulative.length; i++) {
      const q = out.cumulative[i];
      expect(q.p10 <= q.p50 && q.p50 <= q.p90 && q.p10 >= 0).toBe(true);
      if (i) expect(q.p50).toBeGreaterThanOrEqual(out.cumulative[i - 1].p50);
    }
    const p = byKey("316-ponctuel");
    expect(mlEngine(model).forecast({ id: "p", material: "inox", observations: p.weeks, now }).level).toBe("insuffisant");
  });
});

describe("Couverture d'un besoin (niveau 2)", () => {
  const flat = (id: string, perWeek: number, share = 1): CoverageFlow => ({
    id,
    label: id,
    share,
    cumulative: Array.from({ length: 8 }, (_, i) => ({ h: i + 1, p10: perWeek * (i + 1) * 0.7, p50: perWeek * (i + 1), p90: perWeek * (i + 1) * 1.3 })),
  });
  const need = { qtyPerPeriodKg: 4000, periodWeeks: 4, tolerancePct: 10, reactionDays: 7 };
  it("la somme des sources couvre le besoin ; arrêt de la source A → probabilité en chute", () => {
    const r = simulateCoverage([flat("A", 800), flat("B", 400)], need, { horizon: 8, n: 2000 });
    expect(r.total[7].p50).toBeGreaterThan(9000);
    expect(r.total[7].p50).toBeLessThan(10200);
    const withoutA = r.sensitivity.find((s) => s.id === "A")!.probabilityWithout;
    expect(withoutA).toBeLessThan(r.probability);
  });
  it("dépendance : HHI = Σ parts², source dominante", () => {
    const r = simulateCoverage([flat("A", 900), flat("B", 100)], need, { horizon: 8, n: 2000 });
    expect(r.hhi).toBeCloseTo(r.shares.reduce((s, x) => s + x.share ** 2, 0), 6);
    expect(r.dominant!.id).toBe("A");
    expect(r.dominant!.share).toBeGreaterThan(0.85);
  });
  it("part captable : réduit la couverture ; scénario besoin +20 % : probabilité plus faible", () => {
    const full = simulateCoverage([flat("A", 1100)], need, { horizon: 8, n: 2000 });
    const half = simulateCoverage([flat("A", 1100, 0.5)], need, { horizon: 8, n: 2000 });
    expect(half.total[7].p50).toBeCloseTo(full.total[7].p50 / 2, -2);
    const more = simulateCoverage([flat("A", 1100)], need, { horizon: 8, n: 2000, scenario: { needFactor: 1.2 } });
    expect(more.probability).toBeLessThanOrEqual(full.probability);
  });
  it("part captable estimée : défaut prudent sans historique, rapprochée de l'historique sinon", () => {
    expect(estimateCapturableShare({ publishedKg: 0, boughtKg: 0, lots: 0 }, 0.5)).toEqual({ share: 0.5, source: "defaut" });
    const e = estimateCapturableShare({ publishedKg: 10000, boughtKg: 9000, lots: 12 }, 0.5);
    expect(e.source).toBe("historique");
    expect(e.share).toBeGreaterThan(0.75);
    expect(e.share).toBeLessThan(0.9);
  });
  it("recommandations chiffrées sans fausse précision", () => {
    const r = simulateCoverage([flat("A", 300)], need, { horizon: 8, n: 2000 });
    const rec = recommend(r, need, { today: now, target: 0.9, dependencyShare: 0.6, compatibleNotFollowed: 3, radiusKm: 50, irregular: [] });
    expect(rec.map((x) => x.kind)).toEqual(expect.arrayContaining(["acheter_neuf", "dependance", "deuxieme_source"]));
    expect(rec.find((x) => x.kind === "acheter_neuf")!.text).not.toMatch(/\d,\d{2,} t/);
    expect(fmtQty(2347)).toBe("2,3 t");
    expect(fmtQty(347)).toBe("350 kg");
  });
  it("fonction quantile : monotone, jamais négative", () => {
    const q = { p10: 10, p50: 50, p90: 120 };
    let prev = -1;
    for (let u = 0; u <= 1.0001; u += 0.05) {
      const v = invQuantile(q, Math.min(1, u));
      expect(v).toBeGreaterThanOrEqual(prev);
      expect(v).toBeGreaterThanOrEqual(0);
      prev = v;
    }
  });
});

describe("Confidentialité de la vue acheteur", () => {
  const facts: FlowFacts = {
    visibility: "standard",
    category: "tres_regulier",
    profile: "hebdomadaire",
    nDeposits: 40,
    monthlyP50Kg: 7342,
    nextDeposit: { from: "2026-12-14", to: "2026-12-19" },
    trendPerWeek: 0,
    specStability: 1,
    conformity: 0.93,
    nTransactions: 30,
    insufficient: false,
    level: "stats",
  };
  it("standard : fourchette arrondie, jamais le volume exact", () => {
    const v = buyerFlowView(facts);
    expect(v.volume).toBe("3 à 10 t / mois");
    expect(JSON.stringify(v)).not.toMatch(/7342|7 342|7,3/);
    expect(v.nextWindow).toMatch(/entre le 14 décembre et le 19 décembre/);
  });
  it("minimal : catégorie seule ; masqué : « Non communiqué »", () => {
    const m = buyerFlowView({ ...facts, visibility: "minimal" });
    expect(m.volume).toBeUndefined();
    expect(m.nextWindow).toBeUndefined();
    expect(m.category).toBe("Très régulier");
    const h = buyerFlowView({ ...facts, visibility: "masque" });
    expect(h.hidden).toBe(true);
    expect(h.category).toBe("Non communiqué");
  });
  it("peu de dépôts : pas de fourchette (risque de reconstitution) ; conformité masquée sous 5 ventes", () => {
    const v = buyerFlowView({ ...facts, nDeposits: 3, nTransactions: 2 });
    expect(v.volume).toBeUndefined();
    expect(v.conformity).toBeUndefined();
    expect(volumeBucket(400)).toBe("moins de 500 kg / mois");
  });
});

import { calibrateWidening } from "@/lib/forecast/backtest";
import { specCluster, thicknessClass } from "@/lib/forecast/cluster";

describe("Calibration des intervalles et regroupement en flux", () => {
  it("élargit seulement si l'intervalle couvre moins de 80 %", () => {
    const wide = Array.from({ length: 50 }, (_, i) => ({ actual: 100 + (i % 10), q: { p10: 50, p50: 105, p90: 200 } }));
    expect(calibrateWidening(wide)).toBe(1);
    const narrow = Array.from({ length: 50 }, (_, i) => ({ actual: 60 + i * 2, q: { p10: 95, p50: 100, p90: 105 } }));
    expect(calibrateWidening(narrow)).toBeGreaterThan(1);
    expect(calibrateWidening(narrow.slice(0, 5))).toBe(1); // trop peu de points : pas de calibration
  });
  it("même matière, même nuance, même classe d'épaisseur → même flux", () => {
    const a = specCluster({ material: "acier", specs: { nuance: "S235 JR", epaisseur: { min: 8, max: 10 } } });
    const b = specCluster({ material: "acier", specs: { nuance: "s235jr", epaisseur: { min: 6, max: 9 } } });
    const c = specCluster({ material: "acier", specs: { nuance: "S235JR", epaisseur: { min: 20, max: 25 } } });
    expect(a).toBe(b);
    expect(a).not.toBe(c);
    expect(thicknessClass({})).toBeNull();
  });
});
