/** Outils partagés des scripts ML (exécutés avec tsx, hors application). */
import { LARGE_FLOWS, SYNTH_FLOWS, generateAll } from "../src/lib/forecast/synthetic";
import { fillWeeks } from "../src/lib/forecast/stats";
import type { FlowSeries } from "../src/lib/forecast/ml";

/** Date d'ancrage FIXE : les résultats publiés dans docs/ML-EVAL.md sont reproductibles. */
export const ANCHOR = new Date("2026-12-07T12:00:00Z");

/** Jeu « base » (15 flux) ou « etendu » (63 flux : base + jeu de démonstration étendu du chantier O, défaut). */
export const dataset = () => (process.argv.includes("--base") ? "base" : "etendu");
export const specsOf = (d = dataset()) => (d === "base" ? SYNTH_FLOWS : [...SYNTH_FLOWS, ...LARGE_FLOWS]);

export function syntheticSeries(seed = 2026, anchor = ANCHOR): (FlowSeries & { profile: string })[] {
  return generateAll(anchor, anchor, seed, specsOf()).map((f) => ({
    id: `${f.spec.code}#${seed}`,
    material: f.spec.material,
    weeks: fillWeeks(f.weeks, anchor),
    declared: f.spec.declared,
    profile: f.spec.profile,
  }));
}

export const arg = (name: string, def: string) => {
  const i = process.argv.indexOf(`--${name}`);
  return i > 0 ? process.argv[i + 1] : def;
};
