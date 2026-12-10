/**
 * Générateur de séries synthétiques (chantier L7) : ~15 flux aux profils variés sur 12 à 24 mois.
 * Déterministe : même graine + même date de départ → mêmes séries (le préfixe ne change pas quand on prolonge
 * jusqu'à une date plus récente : la démo « vit » sans être réécrite). Toutes ces données sont étiquetées
 * « Données de démonstration » dans l'application et ne sont jamais présentées comme une performance réelle.
 */
import { Rng, seedOf } from "./rng";
import { DAY, isoDay, weekStart, type Declared, type WeekObs } from "./stats";

export interface SynthSpec {
  code: string;
  label: string;
  material: string;
  designation: string;
  profile: "hebdomadaire" | "bimensuel" | "mensuel" | "saisonnier" | "declin" | "croissance" | "erratique" | "ponctuel" | "declare_non_tenu" | "rupture" | "interrompu";
  baseKg: number;
  startWeeksAgo: number; // à la date d'ancrage
  declared?: Declared;
}

export const SYNTH_FLOWS: SynthSpec[] = [
  { code: "s235-hebdo", label: "Chutes S235 8–12 mm", material: "acier", designation: "S235JR", profile: "hebdomadaire", baseKg: 1800, startWeeksAgo: 96, declared: { frequency: "hebdomadaire", volume_kg: 1800, weekdays: [5] } },
  { code: "chene-hebdo", label: "Chutes de chêne massif", material: "bois", designation: "Chêne", profile: "hebdomadaire", baseKg: 600, startWeeksAgo: 80 },
  { code: "6060-bimensuel", label: "Profilés alu 6060", material: "aluminium", designation: "6060", profile: "bimensuel", baseKg: 450, startWeeksAgo: 90 },
  { code: "pehd-bimensuel", label: "Plaques PEHD", material: "plastique", designation: "PEHD", profile: "bimensuel", baseKg: 300, startWeeksAgo: 70 },
  { code: "304l-mensuel", label: "Tôles inox 304L", material: "inox", designation: "1.4307", profile: "mensuel", baseKg: 900, startWeeksAgo: 100 },
  { code: "cuivre-mensuel", label: "Chutes de cuivre", material: "cuivre_laiton", designation: "Cu-ETP", profile: "mensuel", baseKg: 220, startWeeksAgo: 85 },
  { code: "s355-saison", label: "Tubes S355 (atelier saisonnier)", material: "acier", designation: "S355J2", profile: "saisonnier", baseKg: 1200, startWeeksAgo: 104 },
  { code: "sapin-saison", label: "Chutes de sapin", material: "bois", designation: "Sapin", profile: "saisonnier", baseKg: 900, startWeeksAgo: 100 },
  { code: "dc01-declin", label: "Tôles DC01 (activité en baisse)", material: "acier", designation: "DC01", profile: "declin", baseKg: 1500, startWeeksAgo: 78 },
  { code: "5754-croissance", label: "Tôles alu 5754 (activité en hausse)", material: "aluminium", designation: "5754", profile: "croissance", baseKg: 250, startWeeksAgo: 78 },
  { code: "pp-erratique", label: "Chutes PP (irrégulières)", material: "plastique", designation: "PP", profile: "erratique", baseKg: 400, startWeeksAgo: 90 },
  { code: "laiton-erratique", label: "Laiton de décolletage", material: "cuivre_laiton", designation: "CuZn39Pb3", profile: "erratique", baseKg: 150, startWeeksAgo: 75 },
  { code: "316-ponctuel", label: "Surstock inox 316L", material: "inox", designation: "1.4404", profile: "ponctuel", baseKg: 2500, startWeeksAgo: 30 },
  { code: "mdf-declare", label: "Panneaux MDF (déclaré hebdomadaire)", material: "bois", designation: "MDF", profile: "declare_non_tenu", baseKg: 2000, startWeeksAgo: 60, declared: { frequency: "hebdomadaire", volume_kg: 2000 } },
  { code: "s275-rupture", label: "Chutes S275 (changement de nuance)", material: "acier", designation: "S275JR", profile: "rupture", baseKg: 1000, startWeeksAgo: 70 },
];

const MEAN_GAP: Record<SynthSpec["profile"], number> = {
  hebdomadaire: 7,
  bimensuel: 14,
  mensuel: 30,
  saisonnier: 7,
  declin: 7,
  croissance: 9,
  erratique: 21,
  ponctuel: 9999,
  declare_non_tenu: 30,
  rupture: 7,
  interrompu: 7,
};

/** Facteur saisonnier : creux d'été (juillet-août) et de fin d'année. */
function seasonFactor(d: Date): number {
  const m = d.getUTCMonth();
  if (m === 6 || m === 7) return 0.1;
  if (m === 11 && d.getUTCDate() >= 18) return 0.05;
  if (m === 0 && d.getUTCDate() <= 4) return 0.05;
  return 1;
}

/**
 * Série hebdomadaire d'un flux, de sa date de départ jusqu'à `until` (inclus).
 * `anchor` fixe la date de départ (anchor − startWeeksAgo semaines) : prolonger `until` ne modifie pas le passé.
 */
export function generateFlow(spec: SynthSpec, anchor: Date, until: Date, seed = 2026): WeekObs[] {
  const rng = new Rng(seed ^ seedOf(spec.code));
  const start = weekStart(new Date(anchor.getTime() - spec.startWeeksAgo * 7 * DAY));
  const end = weekStart(until).getTime();
  const weeks = new Map<string, WeekObs>();
  for (let t = start.getTime(); t <= end; t += 7 * DAY) weeks.set(isoDay(new Date(t)), { week: isoDay(new Date(t)), deposits: 0, qty_kg: 0, conform: 0, disputes: 0 });
  const total = (end - start.getTime()) / (7 * DAY) + 1;
  const add = (tDay: number, frac: number) => {
    const wk = isoDay(weekStart(new Date(tDay)));
    const w = weeks.get(wk);
    if (!w) return;
    const q = Math.max(20, spec.baseKg * frac * rng.lognormal(0, spec.profile === "erratique" ? 0.8 : 0.25));
    w.deposits++;
    w.qty_kg += Math.round(q);
    // Ventes : 9 sur 10 sans litige.
    if (rng.next() < 0.85) {
      if (rng.next() < 0.9) w.conform = (w.conform ?? 0) + 1;
      else w.disputes = (w.disputes ?? 0) + 1;
    }
  };
  if (spec.profile === "ponctuel") {
    add(start.getTime() + 3 * DAY, 1);
    return [...weeks.values()];
  }
  let t = start.getTime() + (1 + rng.next() * 3) * DAY;
  const endT = end + 7 * DAY;
  while (t < endT) {
    const k = (t - start.getTime()) / (7 * DAY); // semaines depuis le début
    const d = new Date(t);
    let frac = 1;
    let gap = MEAN_GAP[spec.profile];
    switch (spec.profile) {
      case "saisonnier":
        frac = seasonFactor(d);
        break;
      case "declin":
        frac = Math.exp(-k / 35);
        gap = 7 / Math.max(0.25, Math.exp(-k / 50));
        break;
      case "croissance":
        frac = 0.4 + 1.2 * Math.min(1, k / total);
        gap = 9 - 3 * Math.min(1, k / total);
        break;
      case "erratique":
        gap = rng.gamma(0.8, 21 / 0.8) + 2;
        break;
      case "declare_non_tenu":
        gap = 20 + rng.next() * 25;
        frac = 0.3;
        break;
    }
    if (frac > 0.08 || rng.next() < frac * 5) add(t, frac);
    const jitter = spec.profile === "erratique" ? 1 : spec.profile === "mensuel" ? 0.15 : 0.1;
    t += Math.max(2, gap * (1 + jitter * rng.normal())) * DAY;
  }
  if (spec.profile === "interrompu") {
    // Arrêt d'environ 13 semaines au milieu de l'historique (atelier fermé, chantier perdu), puis reprise.
    const all = [...weeks.values()];
    const a = Math.floor(all.length * 0.45);
    const b = Math.min(all.length, a + 13);
    for (let i = a; i < b; i++) Object.assign(all[i], { deposits: 0, qty_kg: 0, conform: 0, disputes: 0 });
  }
  if (spec.profile === "rupture") {
    // Après les deux tiers de l'historique : nouvelle nuance, volumes plus faibles.
    const all = [...weeks.values()];
    const cut = Math.floor(all.length * 0.66);
    all.forEach((w, i) => {
      if (i >= cut && w.deposits) {
        w.qty_kg = Math.round(w.qty_kg * 0.55);
        if (i === cut || all.slice(cut, i).every((x) => !x.deposits)) w.spec_changed = true;
      }
    });
  }
  return [...weeks.values()];
}

export function generateAll(anchor: Date, until: Date, seed = 2026, specs: SynthSpec[] = SYNTH_FLOWS) {
  return specs.map((s) => ({ spec: s, weeks: generateFlow(s, anchor, until, seed) }));
}

// ---------------------------------------------------------------------------------------------
// Jeu de démonstration étendu (chantier O) : 48 flux supplémentaires, 24 mois, tous les profils
// ---------------------------------------------------------------------------------------------

interface Family {
  material: string;
  items: [label: string, designation: string, baseKg: number][];
}
const FAMILIES: Family[] = [
  { material: "acier", items: [["Chutes de tôle S235", "S235JR", 1400], ["Tôles S355", "S355J2", 1100], ["Tubes carrés S235", "S235JR", 700], ["Tôles DC01", "DC01", 900], ["Ronds 42CrMo4", "42CrMo4", 350], ["Tôles galvanisées DX51D", "DX51D", 600], ["Profilés IPE S275", "S275JR", 1600], ["Fers plats S235", "S235JR", 500]] },
  { material: "inox", items: [["Tôles inox 304L", "1.4307", 500], ["Tubes inox 316L", "1.4404", 260], ["Barres inox 303", "1.4305", 180], ["Tôles inox 430", "1.4016", 400]] },
  { material: "aluminium", items: [["Tôles alu 5754", "5754", 320], ["Profilés alu 6060", "6060", 380], ["Plaques alu 5083", "5083", 260], ["Profilés 6063 thermolaqués", "6063", 300], ["Tôles alu 1050", "1050", 200]] },
  { material: "cuivre_laiton", items: [["Laiton CuZn39Pb3", "CuZn39Pb3", 140], ["Tubes cuivre Cu-DHP", "Cu-DHP", 90], ["Chutes cuivre Cu-ETP", "Cu-ETP", 120]] },
  { material: "bois", items: [["Chutes de chêne", "Chêne", 500], ["Panneaux contreplaqué bouleau", "Contreplaqué bouleau", 700], ["Panneaux MDF", "MDF", 1200], ["Panneaux OSB3", "OSB3", 900], ["Chutes de hêtre", "Hêtre", 450], ["Épicéa raboté", "Épicéa", 1000]] },
  { material: "plastique", items: [["Plaques PEHD", "PEHD", 260], ["Plaques PMMA", "PMMA", 150], ["Plaques polycarbonate", "Polycarbonate", 140], ["Chutes PP", "PP", 300], ["PVC expansé", "PVC expansé", 220]] },
];
/** Répartition des 48 profils : tous représentés, dont 3 flux « interrompus puis repris ». */
const PROFILE_MIX: [SynthSpec["profile"], number][] = [
  ["hebdomadaire", 12], ["bimensuel", 7], ["mensuel", 6], ["saisonnier", 5], ["croissance", 4], ["declin", 3],
  ["erratique", 4], ["interrompu", 3], ["ponctuel", 1], ["declare_non_tenu", 2], ["rupture", 1],
];
const PROFILE_SUFFIX: Record<SynthSpec["profile"], string> = {
  hebdomadaire: "", bimensuel: "", mensuel: "", saisonnier: " (saisonnier)", declin: " (activité en baisse)", croissance: " (activité en hausse)",
  erratique: " (irrégulier)", ponctuel: " (surstock)", declare_non_tenu: " (déclaré hebdomadaire)", rupture: " (changement de nuance)", interrompu: " (interrompu puis repris)",
};

/** Liste déterministe des flux du jeu étendu (codes « L01 » à « L48 »). */
export function largeFlowSpecs(): SynthSpec[] {
  const rng = new Rng(seedOf("lbc-demo-large"));
  const profiles = PROFILE_MIX.flatMap(([p, n]) => Array.from({ length: n }, () => p));
  const all = FAMILIES.flatMap((f) => f.items.map((it) => ({ material: f.material, it })));
  return profiles.map((profile, i) => {
    const { material, it } = all[(i * 7) % all.length];
    const [label, designation, baseKg] = it;
    const start = profile === "ponctuel" ? 20 : profile === "croissance" ? 70 + Math.floor(rng.next() * 30) : 104 - Math.floor(rng.next() * 8);
    const spec: SynthSpec = {
      code: `L${String(i + 1).padStart(2, "0")}`,
      label: `${label}${PROFILE_SUFFIX[profile]}`,
      material,
      designation,
      profile,
      baseKg: Math.round(baseKg * (0.7 + rng.next() * 0.6)),
      startWeeksAgo: start,
    };
    if (profile === "declare_non_tenu") spec.declared = { frequency: "hebdomadaire", volume_kg: spec.baseKg };
    else if (profile === "hebdomadaire" && i % 3 === 0) spec.declared = { frequency: "hebdomadaire", volume_kg: spec.baseKg, weekdays: [1 + (i % 5)] };
    return spec;
  });
}

export const LARGE_FLOWS: SynthSpec[] = largeFlowSpecs();

/** Spécification d'un flux de démonstration (jeu de base ou étendu) à partir de son code. */
export const specByCode = (code: string) => SYNTH_FLOWS.find((s) => s.code === code) ?? LARGE_FLOWS.find((s) => s.code === code) ?? null;
