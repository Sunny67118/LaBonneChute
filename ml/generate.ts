/**
 * Génère les séries synthétiques (données de démonstration) au format CSV : ml/data/flux-synthetiques.csv.
 * Usage : npm run ml:generate -- --seed 2026
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { arg, syntheticSeries } from "./common";

const seed = Number(arg("seed", "2026"));
const rows = ["flux,profil,famille,semaine,depots,qty_kg,ventes_conformes,litiges,changement_fiche"];
for (const s of syntheticSeries(seed))
  for (const w of s.weeks) rows.push([s.id, s.profile, s.material, w.week, w.deposits, w.qty_kg, w.conform ?? 0, w.disputes ?? 0, w.spec_changed ? 1 : 0].join(","));
mkdirSync("ml/data", { recursive: true });
writeFileSync("ml/data/flux-synthetiques.csv", rows.join("\n") + "\n");
console.log(`ml/data/flux-synthetiques.csv : ${rows.length - 1} lignes (données de démonstration, graine ${seed})`);
