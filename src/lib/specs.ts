/**
 * Fiche d'identification des matières (chantier K) — moteur partagé client / serveur.
 * Les champs ne sont jamais codés en dur : ils viennent de la table `spec_field_definitions`.
 * Ce module ne fait que des calculs purs (validation, unités, complétude, cohérence, compatibilité).
 */
import { z } from "zod";

export type FieldType = "text" | "number" | "range" | "enum" | "autocomplete" | "boolean" | "date" | "percent" | "multi" | "composition";
export type FieldLevel = "required" | "recommended" | "optional";
export type SpecSection = "identification" | "composition" | "proprietes" | "dimensions" | "tracabilite" | "conformite" | "compatibilite";

export interface FieldOption {
  value: string;
  label: string;
}

export interface FieldDef {
  family: string;
  key: string;
  label_fr: string;
  help_fr: string | null;
  type: FieldType;
  unit: string | null;
  input_units: string[];
  level: FieldLevel;
  options: FieldOption[];
  validation: { min?: number; max?: number; pattern?: string; maxLength?: number; requiredWhen?: { key: string; in: string[] } };
  section: SpecSection;
  show_in_card: boolean;
  filterable: boolean;
  sensitive: boolean;
  ord: number;
  status?: "a_valider" | "valide";
}

export interface RefGrade {
  family: string;
  designation: string;
  aliases: string[];
  standard: string | null;
  number: string | null;
  composition: Record<string, Bound>;
  properties: Record<string, Bound>;
  source: string | null;
  status: "a_valider" | "valide";
}

export interface PlausibilityRange {
  family: string;
  key: string;
  min: number | null;
  max: number | null;
  unit: string | null;
  message: string | null;
}

export interface Bound {
  min?: number | null;
  max?: number | null;
}

export type Specs = Record<string, unknown>;
export type Provenance = "certificat" | "analyse" | "marquage" | "declare" | "normatif" | "ia" | "inconnu";
export type ProvenanceMap = Record<string, Provenance>;

export const SECTIONS: { code: SpecSection; label: string }[] = [
  { code: "identification", label: "Identification" },
  { code: "composition", label: "Composition" },
  { code: "proprietes", label: "Propriétés" },
  { code: "dimensions", label: "Dimensions et état" },
  { code: "tracabilite", label: "Traçabilité et documents" },
  { code: "conformite", label: "Conformité" },
  { code: "compatibilite", label: "Compatibilité" },
];

export const LEVEL_LABELS: Record<FieldLevel, string> = { required: "Obligatoire", recommended: "Recommandé", optional: "Facultatif" };

/** Provenance d'une donnée : libellé, niveau de confiance, explication (jamais de couleur seule : icône + texte). */
export const PROVENANCES: Record<Provenance, { label: string; confidence: "haute" | "moyenne" | "faible" | "aucune"; quality: number; help: string }> = {
  certificat: { label: "Certificat joint", confidence: "haute", quality: 1, help: "Valeur reprise d'un certificat matière joint au lot (ex. certificat 3.1 selon EN 10204)." },
  analyse: { label: "Analyse (labo, XRF, spectro)", confidence: "haute", quality: 1, help: "Valeur mesurée sur ce lot par une analyse (laboratoire, spectromètre, XRF)." },
  marquage: { label: "Marquage visible", confidence: "moyenne", quality: 0.85, help: "Valeur lue sur le marquage des pièces (étiquette, frappe, jet d'encre)." },
  declare: { label: "Déclaré par le vendeur", confidence: "moyenne", quality: 0.8, help: "Valeur indiquée par le vendeur, sous sa responsabilité, sans document justificatif." },
  normatif: { label: "Valeur normative, non mesurée", confidence: "faible", quality: 0.5, help: "Plage typique de la norme pour la nuance déclarée : elle n'a pas été mesurée sur ce lot." },
  ia: { label: "Estimé par l'IA — à confirmer", confidence: "faible", quality: 0.4, help: "Proposition de l'analyse automatique des photos. Elle doit être confirmée par le vendeur." },
  inconnu: { label: "Inconnu", confidence: "aucune", quality: 0, help: "Origine de la valeur non précisée." },
};
export const PROVENANCE_CODES = Object.keys(PROVENANCES) as Provenance[];
/** Provenances qu'un vendeur peut choisir lui-même (certificat : seulement avec un document confirmé). */
export const SELECTABLE_PROVENANCES: Provenance[] = ["certificat", "analyse", "marquage", "declare", "normatif"];

// ---------------------------------------------------------------------------------------------
// Unités : saisie en unités usuelles, stockage en unités SI de la définition.
// ---------------------------------------------------------------------------------------------
const UNIT_GROUPS: Record<string, Record<string, number>> = {
  longueur: { mm: 1, cm: 10, m: 1000, in: 25.4 },
  masse: { g: 0.001, kg: 1, t: 1000 },
  contrainte: { MPa: 1, "N/mm²": 1, GPa: 1000, ksi: 6.894757 },
};

/** Convertit une valeur saisie dans `from` vers l'unité de stockage `to` (même grandeur), sinon renvoie la valeur. */
export function convertUnit(value: number, from: string | null | undefined, to: string | null | undefined): number {
  if (!from || !to || from === to) return value;
  for (const g of Object.values(UNIT_GROUPS)) {
    if (from in g && to in g) return round((value * g[from]) / g[to], 6);
  }
  return value;
}

const round = (n: number, d = 3) => Math.round(n * 10 ** d) / 10 ** d;

// ---------------------------------------------------------------------------------------------
// Valeurs remplies, formatage
// ---------------------------------------------------------------------------------------------
export function isFilled(v: unknown): boolean {
  if (v == null) return false;
  if (typeof v === "string") return v.trim() !== "";
  if (typeof v === "number") return Number.isFinite(v);
  if (typeof v === "boolean") return true;
  if (Array.isArray(v)) return v.length > 0;
  if (typeof v === "object") return Object.values(v as Record<string, unknown>).some((x) => isFilled(x));
  return false;
}

const nf = (n: number) => new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 3 }).format(n);

export function formatBound(b: Bound | number | null | undefined, unit?: string | null): string {
  const u = unit ? ` ${unit}` : "";
  if (b == null) return "Non renseigné";
  if (typeof b === "number") return `${nf(b)}${u}`;
  const { min, max } = b;
  if (min != null && max != null) return min === max ? `${nf(min)}${u}` : `${nf(min)} à ${nf(max)}${u}`;
  if (min != null) return `≥ ${nf(min)}${u}`;
  if (max != null) return `≤ ${nf(max)}${u}`;
  return "Non renseigné";
}

/** Valeur lisible d'un champ (jamais de fausse précision : 3 décimales au plus). */
export function formatSpecValue(def: FieldDef, v: unknown): string {
  if (!isFilled(v)) return "Non renseigné";
  switch (def.type) {
    case "boolean":
      return v ? "Oui" : "Non";
    case "enum":
      return def.options.find((o) => o.value === v)?.label ?? String(v);
    case "multi":
      return (v as string[]).map((x) => def.options.find((o) => o.value === x)?.label ?? x).join(", ");
    case "number":
    case "percent":
      return `${nf(Number(v))}${def.unit ? ` ${def.unit}` : def.type === "percent" ? " %" : ""}`;
    case "range":
      return formatBound(v as Bound, def.unit);
    case "composition":
      return Object.entries(v as Record<string, Bound | number>)
        .filter(([, b]) => isFilled(b))
        .map(([el, b]) => `${el} ${formatBound(b, "%")}`)
        .join(" · ");
    case "date":
      return new Date(String(v)).toLocaleDateString("fr-FR");
    default:
      return String(v);
  }
}

// ---------------------------------------------------------------------------------------------
// Définitions applicables à un lot
// ---------------------------------------------------------------------------------------------
/** Champs d'une famille : communs + famille (+ surstock pour la matière neuve non utilisée), triés par section puis ordre. */
export function defsFor(all: FieldDef[], material: string, condition?: string | null): FieldDef[] {
  const fams = new Set(["commun", material]);
  if (condition === "neuf_non_utilise") fams.add("surstock");
  const byKey = new Map<string, FieldDef>();
  // La définition de la famille remplace la définition commune de même clé.
  for (const d of all.filter((x) => fams.has(x.family)).sort((a, b) => (a.family === "commun" ? -1 : 1) - (b.family === "commun" ? -1 : 1)))
    byKey.set(d.key, d);
  const order = SECTIONS.map((s) => s.code);
  return [...byKey.values()].sort((a, b) => order.indexOf(a.section) - order.indexOf(b.section) || levelRank(a.level) - levelRank(b.level) || a.ord - b.ord);
}
const levelRank = (l: FieldLevel) => (l === "required" ? 0 : l === "recommended" ? 1 : 2);

/** Un champ est obligatoire s'il l'est par défaut, ou conditionnellement (ex. composition obligatoire pour l'inox). */
export function isRequired(def: FieldDef, specs: Specs): boolean {
  if (def.level === "required") return true;
  const w = def.validation?.requiredWhen;
  if (w && w.in.includes(String(specs[w.key] ?? ""))) return true;
  return false;
}

// ---------------------------------------------------------------------------------------------
// Validation Zod générée dynamiquement (client ET serveur, API, Excel)
// ---------------------------------------------------------------------------------------------
const finite = z.number().refine(Number.isFinite, "Nombre invalide");
const boundSchema = z
  .object({ min: finite.nullable().optional(), max: finite.nullable().optional() })
  .refine((b) => b.min == null || b.max == null || b.min <= b.max, "Le minimum doit être inférieur au maximum");

function fieldSchema(d: FieldDef): z.ZodType {
  const v = d.validation ?? {};
  const inBounds = (n: number) => (v.min == null || n >= v.min) && (v.max == null || n <= v.max);
  const boundsMsg = `${d.label_fr} : valeur hors bornes${v.min != null || v.max != null ? ` (${formatBound({ min: v.min, max: v.max }, d.unit)})` : ""}`;
  switch (d.type) {
    case "number":
      return z.coerce.number().refine(Number.isFinite, `${d.label_fr} : nombre attendu`).refine(inBounds, boundsMsg);
    case "percent":
      return z.coerce.number().refine((n) => n >= 0 && n <= 100, `${d.label_fr} : pourcentage entre 0 et 100`);
    case "range":
      return boundSchema.refine((b) => [b.min, b.max].every((n) => n == null || inBounds(n)), boundsMsg);
    case "enum":
      return d.options.length ? z.enum(d.options.map((o) => o.value) as [string, ...string[]], { message: `${d.label_fr} : valeur non reconnue` }) : z.string().max(120);
    case "multi":
      return z.array(d.options.length ? z.enum(d.options.map((o) => o.value) as [string, ...string[]]) : z.string().max(120)).max(30);
    case "boolean":
      return z.boolean();
    case "date":
      return z.string().regex(/^\d{4}-\d{2}-\d{2}$/, `${d.label_fr} : date AAAA-MM-JJ attendue`);
    case "composition":
      return z.record(z.string().regex(/^[A-Z][a-z]?$/, "Symbole chimique attendu (ex. Cr)"), boundSchema.refine((b) => [b.min, b.max].every((n) => n == null || (n >= 0 && n <= 100)), "Teneur entre 0 et 100 %"));
    default: {
      let s = z.string().trim().max(v.maxLength ?? 300);
      if (v.pattern) s = s.regex(new RegExp(v.pattern), `${d.label_fr} : format invalide`);
      return s;
    }
  }
}

export interface SpecIssue {
  key: string;
  message: string;
}

/**
 * Valide et nettoie une fiche : clés inconnues ignorées, valeurs vides retirées, types et bornes vérifiés.
 * `enforceRequired` : les champs obligatoires doivent être renseignés (publication).
 */
export function validateSpecs(defs: FieldDef[], raw: unknown, opts: { enforceRequired: boolean }): { specs: Specs; errors: SpecIssue[] } {
  const input = raw && typeof raw === "object" && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
  const specs: Specs = {};
  const errors: SpecIssue[] = [];
  for (const d of defs) {
    let v = input[d.key];
    if (typeof v === "string" && ["number", "percent"].includes(d.type)) v = v.replace(",", ".").trim();
    if (!isFilled(v)) continue;
    if (d.type === "composition" && v && typeof v === "object") {
      // Retire les éléments vides avant validation
      v = Object.fromEntries(Object.entries(v as Record<string, Bound>).filter(([, b]) => isFilled(b)));
    }
    const r = fieldSchema(d).safeParse(v);
    if (r.success) specs[d.key] = r.data;
    else errors.push({ key: d.key, message: r.error.issues[0]?.message?.startsWith(d.label_fr) ? r.error.issues[0].message : `${d.label_fr} : ${r.error.issues[0]?.message ?? "valeur invalide"}` });
  }
  if (opts.enforceRequired) {
    for (const d of defs) if (isRequired(d, specs) && !isFilled(specs[d.key]) && !errors.some((e) => e.key === d.key)) errors.push({ key: d.key, message: `${d.label_fr} : obligatoire` });
  }
  return { specs, errors };
}

/**
 * Provenance nettoyée : seulement pour les champs sensibles renseignés. « Certificat joint » exige un document
 * confirmé qui justifie le champ ; sinon la provenance redescend à « Déclaré par le vendeur ». L'IA reste « à confirmer ».
 */
export function cleanProvenance(defs: FieldDef[], specs: Specs, raw: unknown, certifiedKeys: Set<string>): ProvenanceMap {
  const input = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out: ProvenanceMap = {};
  for (const d of defs) {
    if (!d.sensitive || !isFilled(specs[d.key])) continue;
    let p = (PROVENANCE_CODES as string[]).includes(String(input[d.key])) ? (input[d.key] as Provenance) : "declare";
    if (p === "certificat" && !certifiedKeys.has(d.key)) p = "declare";
    out[d.key] = p;
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Score de complétude (0–100 %) et étiquette
// ---------------------------------------------------------------------------------------------
const LEVEL_WEIGHT: Record<FieldLevel, number> = { required: 3, recommended: 2, optional: 1 };
export type SpecLabel = "base" | "complete" | "certifiee";
export const SPEC_LABELS: Record<SpecLabel, string> = { base: "Fiche de base", complete: "Fiche complète", certifiee: "Fiche certifiée" };

export interface Completeness {
  score: number;
  label: SpecLabel;
  missingRequired: FieldDef[];
  /** Champs qui feraient le plus progresser le score. */
  suggestions: { key: string; label: string; gain: number }[];
  limited: boolean;
}

export function computeCompleteness(defs: FieldDef[], specs: Specs, prov: ProvenanceMap, opts: { hasConfirmedCertificate: boolean; family?: string }): Completeness {
  let total = 0;
  let got = 0;
  const missingRequired: FieldDef[] = [];
  const gains: { key: string; label: string; gain: number }[] = [];
  for (const d of defs) {
    const w = isRequired(d, specs) ? LEVEL_WEIGHT.required : LEVEL_WEIGHT[d.level];
    total += w;
    if (isFilled(specs[d.key])) {
      const q = d.sensitive ? PROVENANCES[prov[d.key] ?? "declare"].quality : 1;
      got += w * q;
      if (d.sensitive && q < 1) gains.push({ key: d.key, label: `${d.label_fr} : joindre un certificat ou une analyse`, gain: w * (1 - q) });
    } else {
      if (isRequired(d, specs)) missingRequired.push(d);
      gains.push({ key: d.key, label: d.label_fr, gain: w });
    }
  }
  const score = total ? Math.round((got / total) * 100) : 0;
  const limited = opts.family === "autre";
  let label: SpecLabel = "base";
  if (!limited && missingRequired.length === 0 && score >= 70) label = opts.hasConfirmedCertificate ? "certifiee" : "complete";
  else if (!limited && missingRequired.length === 0 && opts.hasConfirmedCertificate && score >= 60) label = "certifiee";
  const suggestions = gains
    .sort((a, b) => b.gain - a.gain)
    .slice(0, 5)
    .map((g) => ({ ...g, gain: total ? Math.max(1, Math.round((g.gain / total) * 100)) : 0 }));
  return { score, label, missingRequired, suggestions, limited };
}

// ---------------------------------------------------------------------------------------------
// Cohérence (alertes non bloquantes)
// ---------------------------------------------------------------------------------------------
const norm = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[\s\-_.]/g, "");

export function findGrade(grades: RefGrade[], family: string, designation: unknown): RefGrade | null {
  if (typeof designation !== "string" || !designation.trim()) return null;
  const n = norm(designation);
  const fams = family === "inox" ? ["inox", "acier"] : family === "acier" ? ["acier", "inox"] : [family];
  return grades.find((g) => fams.includes(g.family) && (norm(g.designation) === n || g.aliases.some((a) => norm(a) === n) || (g.number && norm(g.number) === n))) ?? null;
}

const overlaps = (a: Bound, b: Bound) => (a.max == null || b.min == null || a.max >= b.min) && (a.min == null || b.max == null || a.min <= b.max);
const asBound = (v: unknown): Bound | null => (typeof v === "number" ? { min: v, max: v } : v && typeof v === "object" ? (v as Bound) : null);

/** Clé de la désignation selon la famille. */
export const DESIGNATION_KEYS = ["nuance", "alliage", "designation", "essence", "polymere", "reference_fabricant"];
export const designationOf = (specs: Specs, grade?: string | null) => {
  for (const k of DESIGNATION_KEYS) if (typeof specs[k] === "string" && (specs[k] as string).trim()) return specs[k] as string;
  return grade ?? null;
};

export function coherenceWarnings(
  defs: FieldDef[],
  specs: Specs,
  ctx: { family: string; grades: RefGrade[]; ranges: PlausibilityRange[]; weightKg?: number | null },
): SpecIssue[] {
  const out: SpecIssue[] = [];
  const grade = findGrade(ctx.grades, ctx.family, designationOf(specs));
  // 1. Composition saisie incohérente avec la nuance déclarée
  const comp = specs.composition as Record<string, Bound | number> | undefined;
  if (grade && comp) {
    for (const [el, v] of Object.entries(comp)) {
      const ref = grade.composition[el];
      const b = asBound(v);
      if (ref && b && !overlaps(b, ref)) out.push({ key: "composition", message: `${el} ${formatBound(b, "%")} : hors de la plage normative de ${grade.designation} (${formatBound(ref, "%")}). Vérifiez la nuance ou la composition.` });
    }
  }
  // 2. Plages plausibles (référentiel éditable)
  for (const r of ctx.ranges.filter((x) => x.family === ctx.family || x.family === "commun")) {
    if (r.key === "densite") continue;
    const b = asBound(specs[r.key]);
    if (!b) continue;
    const vals = [b.min, b.max].filter((n): n is number => n != null);
    if (vals.some((n) => (r.min != null && n < Number(r.min)) || (r.max != null && n > Number(r.max)))) {
      const d = defs.find((x) => x.key === r.key);
      out.push({ key: r.key, message: r.message ?? `${d?.label_fr ?? r.key} : valeur hors de la plage plausible (${formatBound({ min: r.min, max: r.max }, r.unit)}).` });
    }
  }
  // 3. Poids estimé incompatible avec volume × densité
  const dens = ctx.ranges.find((x) => x.family === ctx.family && x.key === "densite");
  const t = asBound(specs.epaisseur), w = asBound(specs.largeur), l = asBound(specs.longueur);
  const n = typeof specs.nombre_pieces === "number" ? specs.nombre_pieces : null;
  if (dens && ctx.weightKg && t && w && l && n && [t.max, w.max, l.max, t.min, w.min, l.min].every((x) => x != null)) {
    const vMin = (t.min! * w.min! * l.min! * n) / 1e9; // m³
    const vMax = (t.max! * w.max! * l.max! * n) / 1e9;
    const kgMin = vMin * Number(dens.min ?? 0);
    const kgMax = vMax * Number(dens.max ?? dens.min ?? 0);
    if (kgMax > 0 && (ctx.weightKg > kgMax * 3 || ctx.weightKg < kgMin / 3))
      out.push({ key: "poids", message: `Poids estimé (${nf(ctx.weightKg)} kg) éloigné du calcul volume × densité (${nf(Math.round(kgMin))} à ${nf(Math.round(kgMax))} kg). Vérifiez les dimensions, le nombre de pièces ou le poids.` });
  }
  // 4. Contradictions simples d'état de surface
  const surface = String(specs.surface ?? "");
  if (ctx.family === "inox" && specs.finition_inox && ["peint", "prelaque"].includes(surface))
    out.push({ key: "surface", message: "Surface peinte ou prélaquée alors qu'une finition inox (brossé, 2B…) est indiquée : vérifiez." });
  if (specs.traitement === "non_traite" && ["autoclave", "ignifuge"].includes(String(specs.traitement_detail ?? "")))
    out.push({ key: "traitement", message: "« Non traité » incohérent avec le détail de traitement indiqué." });
  return out;
}

/** Plages normatives de la nuance (préremplissage « Utiliser la composition normative »). */
export function normativeComposition(grade: RefGrade | null): Record<string, Bound> | null {
  if (!grade || !Object.keys(grade.composition).length) return null;
  return grade.composition;
}

// ---------------------------------------------------------------------------------------------
// Compatibilité avec un cahier des charges acheteur
// ---------------------------------------------------------------------------------------------
export interface RequirementCriteria {
  grades?: string[];
  ranges?: Record<string, Bound>;
  exclude?: Record<string, string[]>;
  require?: Record<string, string[]>;
  certificate_required?: boolean;
  min_completeness?: number;
  min_quantity_kg?: number;
}

export type CompatStatus = "ok" | "unknown" | "ko";
export type Verdict = "conforme" | "a_verifier" | "non_conforme";
export const VERDICT_LABELS: Record<Verdict, string> = { conforme: "Conforme", a_verifier: "À vérifier", non_conforme: "Non conforme" };

export interface CompatResult {
  verdict: Verdict;
  criteria: { label: string; status: CompatStatus; reason: string }[];
}

export interface CompatLot {
  material: string;
  specs: Specs;
  grade?: string | null;
  spec_certified?: boolean;
  completeness?: number;
  estimated_weight_kg?: number | string;
}

export function compatibility(defs: FieldDef[], req: { material: string; criteria: RequirementCriteria }, lot: CompatLot): CompatResult {
  const c = req.criteria ?? {};
  const out: CompatResult["criteria"] = [];
  const label = (k: string) => defs.find((d) => d.key === k)?.label_fr ?? k;
  const unit = (k: string) => defs.find((d) => d.key === k)?.unit ?? "";
  if (req.material !== lot.material) {
    out.push({ label: "Matière", status: "ko", reason: `Matière ${lot.material} ≠ ${req.material} demandée` });
    return { verdict: "non_conforme", criteria: out };
  }
  out.push({ label: "Matière", status: "ok", reason: "Matière demandée" });
  if (c.grades?.length) {
    const d = designationOf(lot.specs, lot.grade);
    if (!d) out.push({ label: "Nuance", status: "unknown", reason: "Nuance non renseignée" });
    else {
      const ok = c.grades.some((g) => norm(g) === norm(d) || norm(d).includes(norm(g)));
      out.push({ label: "Nuance", status: ok ? "ok" : "ko", reason: ok ? `${d} acceptée` : `${d} ne fait pas partie des nuances acceptées (${c.grades.join(", ")})` });
    }
  }
  for (const [k, want] of Object.entries(c.ranges ?? {})) {
    const have = asBound(lot.specs[k]);
    const u = unit(k);
    if (!have || (have.min == null && have.max == null)) {
      out.push({ label: label(k), status: "unknown", reason: `${label(k)} non renseigné(e)` });
      continue;
    }
    const lo = have.min ?? have.max!;
    const hi = have.max ?? have.min!;
    if ((want.min != null && hi < want.min) || (want.max != null && lo > want.max)) {
      const reason = want.min != null && hi < want.min ? `${label(k)} ${formatBound(have, u)} < ${formatBound(want.min, u)} demandés` : `${label(k)} ${formatBound(have, u)} > ${formatBound(want.max!, u)} maximum`;
      out.push({ label: label(k), status: "ko", reason });
    } else if ((want.min != null && lo < want.min) || (want.max != null && hi > want.max)) {
      out.push({ label: label(k), status: "unknown", reason: `${label(k)} ${formatBound(have, u)} : en partie hors de ${formatBound(want, u)}` });
    } else out.push({ label: label(k), status: "ok", reason: `${label(k)} ${formatBound(have, u)} dans ${formatBound(want, u)}` });
  }
  for (const [k, vals] of Object.entries(c.exclude ?? {})) {
    const v = lot.specs[k];
    if (!isFilled(v)) out.push({ label: label(k), status: "unknown", reason: `${label(k)} non renseigné(e)` });
    else {
      const arr = Array.isArray(v) ? (v as string[]) : [String(v)];
      const hit = arr.find((x) => vals.includes(x));
      out.push({ label: label(k), status: hit ? "ko" : "ok", reason: hit ? `${label(k)} « ${hit} » exclu(e)` : `${label(k)} sans valeur exclue` });
    }
  }
  for (const [k, vals] of Object.entries(c.require ?? {})) {
    const v = lot.specs[k];
    if (!isFilled(v)) out.push({ label: label(k), status: "unknown", reason: `${label(k)} non renseigné(e)` });
    else {
      const arr = Array.isArray(v) ? (v as string[]) : [String(v)];
      const ok = arr.some((x) => vals.includes(x));
      out.push({ label: label(k), status: ok ? "ok" : "ko", reason: ok ? `${label(k)} conforme` : `${label(k)} « ${arr.join(", ")} » hors des valeurs demandées` });
    }
  }
  if (c.certificate_required) out.push({ label: "Certificat", status: lot.spec_certified ? "ok" : "ko", reason: lot.spec_certified ? "Certificat matière joint" : "Certificat obligatoire, absent" });
  if (c.min_completeness != null && lot.completeness != null)
    out.push({ label: "Complétude", status: lot.completeness >= c.min_completeness ? "ok" : "ko", reason: `Fiche complète à ${lot.completeness} % (minimum ${c.min_completeness} %)` });
  if (c.min_quantity_kg != null && lot.estimated_weight_kg != null)
    out.push({ label: "Quantité", status: Number(lot.estimated_weight_kg) >= c.min_quantity_kg ? "ok" : "unknown", reason: `${nf(Number(lot.estimated_weight_kg))} kg (besoin ${nf(c.min_quantity_kg)} kg)` });
  const verdict: Verdict = out.some((x) => x.status === "ko") ? "non_conforme" : out.some((x) => x.status === "unknown") ? "a_verifier" : "conforme";
  return { verdict, criteria: out };
}

// ---------------------------------------------------------------------------------------------
// Versions : quelles modifications sont « importantes » (notification des acheteurs intéressés)
// ---------------------------------------------------------------------------------------------
export function changedKeys(a: Specs, b: Specs): string[] {
  const keys = new Set([...Object.keys(a), ...Object.keys(b)]);
  return [...keys].filter((k) => JSON.stringify(a[k] ?? null) !== JSON.stringify(b[k] ?? null)).sort();
}

export function isImportantChange(defs: FieldDef[], keys: string[]): boolean {
  return keys.some((k) => {
    const d = defs.find((x) => x.key === k);
    return !d || d.sensitive || d.level === "required" || d.section === "dimensions";
  });
}
