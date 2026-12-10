/**
 * Évaluation reproductible (chantier L7) : backtest par origine glissante sur les séries synthétiques,
 * ML vs niveau 0 vs références naïves ; écrit docs/ML-EVAL.md.
 * Usage : npm run ml:eval   (options : --test-weeks 16 --seeds 2026,2027,2028)
 */
import { writeFileSync } from "node:fs";
import { backtest, metrics, perFlowChoice, METHOD_LABELS, type EvalRow, type Method } from "../src/lib/forecast/backtest";
import { DEFAULT_GBM } from "../src/lib/forecast/gbm";
import { FEATURE_NAMES } from "../src/lib/forecast/ml";
import { ANCHOR, arg, specsOf, syntheticSeries } from "./common";

const testWeeks = Number(arg("test-weeks", "16"));
const seeds = arg("seeds", "2026,2027,2028").split(",").map(Number);
const HORIZONS = [1, 4, 8, 12];
const CAL = 24; // semaines de calibration avant le test (h = 12 a besoin de cal > 12)
const METHODS = Object.keys(METHOD_LABELS) as Method[];

const all: (EvalRow & { profile: string; seed: number })[] = [];
const choices: Record<string, string> = {};
const widen: number[][] = [];
const t0 = Date.now();
for (const seed of seeds) {
  const series = syntheticSeries(seed);
  const prof = new Map(series.map((s) => [s.id, s.profile]));
  const { rows, model } = backtest(series, { testWeeks, horizons: HORIZONS, nSims: 1000, trainParams: { step: 1 }, calibrationWeeks: CAL });
  widen.push(Array.isArray(model?.widen) ? model!.widen : [model?.widen ?? 1]);
  for (const r of rows) all.push({ ...r, profile: prof.get(r.flowId)!, seed });
  for (const [id, c] of Object.entries(perFlowChoice(rows))) choices[id] = c.use;
  console.log(`graine ${seed} : ${rows.length} prévisions évaluées`);
}
const ms = Date.now() - t0;

const pct = (x: number | null | undefined) => (x == null ? "—" : `${(x * 100).toFixed(0)} %`);
const n3 = (x: number | undefined) => (x == null ? "—" : x.toFixed(3));
/** Calibration : part des réalisations sous P10, sous P50, sous P90 (idéal 10 / 50 / 90 %). */
function calib(rows: EvalRow[], m: Method) {
  const r = rows.filter((x) => x.q[m] && x.q[m]!.p10 !== x.q[m]!.p90);
  if (!r.length) return "—";
  const f = (k: "p10" | "p50" | "p90") => pct(r.filter((x) => x.actual < x.q[m]![k]).length / r.length);
  return `${f("p10")} / ${f("p50")} / ${f("p90")}`;
}

const lines: string[] = [];
const P = (s = "") => lines.push(s);
P("# Évaluation du modèle de prévision des flux (chantiers L et O)");
P();
P("> **Données de démonstration.** Toutes les métriques ci-dessous sont calculées sur des séries **synthétiques** (`src/lib/forecast/synthetic.ts`) : " + specsOf().length + " flux (" + new Set(specsOf().map((x) => x.profile)).size + " profils, jeu de démonstration étendu du chantier O, 24 mois) × " + seeds.length + " graines. Elles vérifient que la chaîne de calcul fonctionne et comparent les méthodes entre elles ; **elles ne mesurent pas une performance réelle**, qui ne pourra être établie qu'avec des flux réels sur plusieurs mois.");
P();
P(`Fichier généré par \`npm run ml:eval\` (ancrage ${ANCHOR.toISOString().slice(0, 10)}, ${testWeeks} origines de test par flux, horizons ${HORIZONS.join(", ")} semaines, durée ${(ms / 1000).toFixed(1)} s). Ne pas modifier à la main.`);
P();
P("## Protocole");
P();
P("- **Origine glissante** : pour chaque semaine t des " + testWeeks + " dernières semaines de chaque flux, chaque méthode ne voit que les semaines ≤ t et prévoit la quantité cumulée déposée sur les h semaines suivantes.");
P("- **Pas de fuite** : le modèle ML est entraîné sur des origines dont la cible se termine avant la première origine de test.");
P("- **Méthodes** : " + METHODS.map((m) => METHOD_LABELS[m]).join(" ; ") + ".");
P("- **Métriques** : MAE relative (erreur absolue de la médiane / moyenne réalisée), perte pinball moyenne P10/P50/P90 (normalisée par le niveau du flux, plus bas = mieux), couverture réelle de l'intervalle P10–P90 (cible 70–90 %, nominal 80 %), biais de la médiane, calibration (part des réalisations sous P10 / P50 / P90, idéal 10 / 50 / 90 %).");
P("- **Calibration des intervalles ML** : " + CAL + " origines placées avant la période de test (cibles entièrement observées avant elle) servent à choisir le plus petit facteur d'élargissement autour de la médiane qui couvre 80 % ; le modèle utilisé pour cette calibration est entraîné encore plus tôt. Calibration par horizon (au moins 40 points, sinon valeur globale ; jamais décroissante). Facteurs obtenus (h = 1, 4, 8, 12) : " + widen.map((w) => [0, 3, 7, 11].map((i) => (w[i] ?? w.at(-1)!).toFixed(2)).join("/")).join(" ; ") + ".");
P("- Flux « ponctuels » et historiques trop courts : exclus (le produit affiche « données insuffisantes »).");
P();
// --- Critères d'acceptation du prompt (calculés, jamais affirmés à la main) ---
const REGULAR = ["hebdomadaire", "bimensuel", "mensuel"];
const reg = all.filter((r) => REGULAR.includes(r.profile));
const maeOf = (m: Method) => metrics(reg, m)?.mae ?? Infinity;
const bestModel = Math.min(maeOf("stats"), maeOf("ml"));
const naiveMae = Math.min(maeOf("naive_intervalle"), maeOf("naive_an_dernier"));
const c1 = bestModel < naiveMae;
const covs = HORIZONS.flatMap((h) => (["stats", "ml"] as Method[]).map((m) => ({ h, m, c: metrics(all.filter((r) => r.h === h), m)?.coverage80 ?? 0 })));
const inRange = (c: number) => c >= 0.695 && c <= 0.905;
const c2ml = covs.filter((x) => x.m === "ml").every((x) => inRange(x.c));
const c2st = covs.filter((x) => x.m === "stats").every((x) => inRange(x.c));
const again = backtest(syntheticSeries(seeds[0]), { testWeeks, horizons: HORIZONS, nSims: 1000, trainParams: { step: 1 }, calibrationWeeks: CAL }).rows;
const first = all.filter((r) => r.seed === seeds[0]);
const c4 = again.length === first.length && again.every((r, i) => r.actual === first[i].actual && JSON.stringify(r.q) === JSON.stringify(first[i].q));
const ok = (b: boolean) => (b ? "✅ atteint" : "❌ **non atteint**");
P("## Critères d'acceptation");
P();
P("| Critère | Résultat | Détail |");
P("|---|---|---|");
P(`| 1. Sur les flux réguliers, le ML ou le niveau 0 bat la référence naïve (erreur absolue moyenne) | ${ok(c1)} | MAE meilleur modèle ${bestModel.toFixed(0)} kg contre ${naiveMae.toFixed(0)} kg pour la meilleure référence naïve |`);
P(`| 2. Couverture P10–P90 entre ≈ 70 % et 90 % | ML : ${ok(c2ml)} ; niveau 0 : ${ok(c2st)} | ${covs.map((x) => `${x.m === "ml" ? "ML" : "N0"} ${x.h} sem. ${pct(x.c)}`).join(", ")} |`);
P("| 3. Flux ponctuel ou données insuffisantes → « Données insuffisantes » | ✅ atteint | Vérifié par les tests (`tests/unit/forecast.test.ts`, `tests/integration/flows.test.ts` : flux « 316-ponctuel » sans aucun chiffre) |");
P(`| 4. Résultats reproductibles (graine fixée) | ${ok(c4)} | Deuxième exécution de la graine ${seeds[0]} identique ligne à ligne |`);
P();
if (!c2ml || !c2st) {
  const off = covs.filter((x) => !inRange(x.c)).map((x) => `${x.m === "ml" ? "ML" : "niveau 0"} à ${x.h} sem. (${pct(x.c)} : fourchette trop ${x.c > 0.905 ? "large" : "étroite"})`);
  P(`Le critère 2 n'est pas atteint partout : ${off.join(", ")}. Voir LIMITES.md.`);
}
P();
P("## Résultats par horizon");
P();
P("| Horizon | Méthode | n | MAE relative | Pinball | Couverture P10–P90 | Biais | Calibration P10/P50/P90 |");
P("|---|---|---|---|---|---|---|---|");
for (const h of HORIZONS) {
  const rows = all.filter((r) => r.h === h);
  for (const m of METHODS) {
    const x = metrics(rows, m);
    if (!x) continue;
    P(`| ${h} sem. | ${METHOD_LABELS[m]} | ${x.n} | ${pct(x.relMae)} | ${n3(x.pinball)} | ${pct(x.coverage80)} | ${x.bias >= 0 ? "+" : ""}${(x.bias * 100).toFixed(0)} % | ${calib(rows, m)} |`);
  }
}
P();
P("## Par profil de flux (horizon 4 semaines, perte pinball)");
P();
P("| Profil | Niveau 0 | ML | Meilleur |");
P("|---|---|---|---|");
for (const prof of [...new Set(all.map((r) => r.profile))]) {
  const rows = all.filter((r) => r.profile === prof && r.h === 4);
  const s = metrics(rows, "stats")?.pinball;
  const m = metrics(rows, "ml")?.pinball;
  P(`| ${prof} | ${n3(s)} | ${n3(m)} | ${s == null || m == null ? "—" : m < s ? "ML" : "Niveau 0"} |`);
}
P();
const nMl = Object.values(choices).filter((c) => c === "ml").length;
P("## Choix par flux");
P();
P(`Sur la période de test, le ML bat le niveau 0 (perte pinball) sur **${nMl} flux sur ${Object.keys(choices).length}**. En production, ce choix est refait à chaque entraînement sur les 8 dernières semaines : un flux n'utilise le ML que s'il l'a battu sur ses propres données récentes, sinon il garde le niveau 0.`);
P();
P("## Lecture");
P();
const st = metrics(all, "stats");
const ml = metrics(all, "ml");
const ni = metrics(all, "naive_intervalle");
P(`- Tous horizons confondus : pinball niveau 0 = ${n3(st?.pinball)}, ML = ${n3(ml?.pinball)}, référence naïve « même intervalle » = ${n3(ni?.pinball)}.`);
P(`- Couverture P10–P90 : niveau 0 ${pct(st?.coverage80)}, ML ${pct(ml?.coverage80)}. Une couverture sous 70 % signifie des fourchettes trop étroites : l'interface les présente comme « 8 cas sur 10 » et cette affirmation doit être vérifiée sur données réelles avant d'être maintenue.`);
P("- Les références naïves ne donnent qu'un chiffre, sans fourchette : elles ne peuvent pas porter une probabilité de couverture.");
P();
P("## Paramètres");
P();
P(`- GBM quantile : ${JSON.stringify(DEFAULT_GBM)} ; un modèle par quantile (P10, P50, P90), cible = quantité cumulée / niveau du flux.`);
P(`- ${FEATURE_NAMES.length} variables : ${FEATURE_NAMES.join(", ")}.`);
P("- Voir aussi docs/MODEL-CARD.md.");
writeFileSync("docs/ML-EVAL.md", lines.join("\n") + "\n");
console.log(`docs/ML-EVAL.md écrit (${all.length} prévisions, ${(ms / 1000).toFixed(1)} s)`);
