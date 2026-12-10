import "server-only";
import { getDb, type Queryable } from "./db";
import { UserError } from "@/lib/errors";
import {
  changedKeys,
  cleanProvenance,
  coherenceWarnings,
  computeCompleteness,
  defsFor,
  isImportantChange,
  validateSpecs,
  type Completeness,
  type FieldDef,
  type PlausibilityRange,
  type ProvenanceMap,
  type RefGrade,
  type SpecIssue,
  type Specs,
} from "@/lib/specs";
import { INITIAL_FIELD_DEFINITIONS, INITIAL_GRADES, INITIAL_HAZARD_QUESTIONS, INITIAL_RANGES, INITIAL_USAGE_TAGS } from "./specs-data";

export class SpecError extends UserError {
  constructor(public issues: SpecIssue[], prefix = "Fiche technique incomplète") {
    super(`${prefix} : ${issues.map((i) => i.message).join(" ; ")}`);
  }
}

export interface HazardQuestion {
  code: string;
  family: string | null;
  question: string;
}

export interface SpecRefs {
  defs: FieldDef[];
  grades: RefGrade[];
  ranges: PlausibilityRange[];
  hazards: HazardQuestion[];
}

const SEED_FLAG = "spec_referentials_seeded_v1";

/** Copie les référentiels initiaux en base, une seule fois (ensuite, seule l'administration les modifie). */
export async function ensureSpecReferentials(q: Queryable) {
  const done = await q.one("select 1 from settings where key = $1", [SEED_FLAG]);
  if (done) return;
  for (const d of INITIAL_FIELD_DEFINITIONS) {
    await q.query(
      `insert into spec_field_definitions(family, key, label_fr, help_fr, type, unit, input_units, level, options, validation, section, show_in_card, filterable, sensitive, ord)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15) on conflict (family, key) do nothing`,
      [d.family, d.key, d.label_fr, d.help_fr, d.type, d.unit, d.input_units, d.level, JSON.stringify(d.options), JSON.stringify(d.validation), d.section, d.show_in_card, d.filterable, d.sensitive, d.ord],
    );
  }
  for (const g of INITIAL_GRADES) {
    await q.query(
      `insert into reference_grades(family, designation, aliases, standard, number, composition, properties, source, source_date, note)
       values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) on conflict (family, designation) do nothing`,
      [g.family, g.designation, g.aliases ?? [], g.standard ?? null, g.number ?? null, JSON.stringify(g.composition ?? {}), JSON.stringify(g.properties ?? {}), g.source ?? null, g.source ? "2026-12-10" : null, g.note ?? null],
    );
  }
  for (const r of INITIAL_RANGES)
    await q.query("insert into plausibility_ranges(family, key, min, max, unit, message) values ($1,$2,$3,$4,$5,$6) on conflict (family, key) do nothing", [r.family, r.key, r.min, r.max, r.unit, r.message || null]);
  for (const [i, h] of INITIAL_HAZARD_QUESTIONS.entries())
    await q.query("insert into hazard_questions(code, family, question, ord) values ($1,$2,$3,$4) on conflict (code) do nothing", [h.code, h.family, h.question, i]);
  for (const t of INITIAL_USAGE_TAGS)
    await q.query("insert into usage_tags(family, code, label, ord) values ($1,$2,$3,$4) on conflict (family, code) do nothing", [t.family, t.code, t.label, t.ord]);
  await q.query("insert into settings(key, value, description) values ($1, 'true'::jsonb, 'Référentiels matières initiaux copiés') on conflict (key) do nothing", [SEED_FLAG]);
}

let cache: { at: number; refs: SpecRefs } | null = null;
/** Après une modification par l'admin. */
export const invalidateSpecRefs = () => {
  cache = null;
};

export async function loadSpecRefs(q?: Queryable): Promise<SpecRefs> {
  if (cache && Date.now() - cache.at < 30_000) return cache.refs;
  const db = q ?? (await getDb());
  const defs = await db.query<FieldDef & { validation: FieldDef["validation"] | null }>(
    `select family, key, label_fr, help_fr, type, unit, input_units, level, options, validation, section, show_in_card, filterable, sensitive, ord, status
     from spec_field_definitions where active order by family, ord`,
  );
  const grades = await db.query<RefGrade>("select family, designation, aliases, standard, number, composition, properties, source, status from reference_grades order by family, designation");
  const ranges = (await db.query<PlausibilityRange>("select family, key, min, max, unit, message from plausibility_ranges")).map((r) => ({
    ...r,
    min: r.min == null ? null : Number(r.min),
    max: r.max == null ? null : Number(r.max),
  }));
  const hazards = await db.query<HazardQuestion>("select code, family, question from hazard_questions where active order by ord");
  const refs = { defs: defs.map((d) => ({ ...d, validation: d.validation ?? {} })), grades, ranges, hazards };
  cache = { at: Date.now(), refs };
  return refs;
}

export const hazardQuestionsFor = (refs: SpecRefs, material: string) => refs.hazards.filter((h) => h.family == null || h.family === material);

/**
 * Garde-fou « déchet dangereux » (K7) : la case de non-dangerosité est obligatoire et toute réponse positive
 * bloque la publication. Aucun avis juridique : renvoi vers la filière adaptée et l'avertissement déchet / sous-produit.
 */
export function checkHazard(refs: SpecRefs, material: string, h: { declared?: boolean | null; answers?: Record<string, unknown> | null }) {
  const qs = hazardQuestionsFor(refs, material);
  const yes = qs.filter((x) => h.answers?.[x.code] === true || h.answers?.[x.code] === "oui");
  if (yes.length)
    throw new UserError(
      `Publication impossible : La Bonne Chute est réservée aux lots non dangereux (${yes.map((y) => y.question.replace(/ \?$/, "").toLowerCase()).join(" ; ")}). Ce lot relève d'une filière de traitement adaptée aux déchets dangereux : rapprochez-vous d'un prestataire agréé. Voir l'avertissement déchet / sous-produit dans les conditions générales.`,
    );
  if (!h.declared) throw new UserError("Cochez la déclaration « Je déclare que ce lot ne contient pas de déchet dangereux » pour publier.");
  return Object.fromEntries(qs.map((x) => [x.code, false]));
}

export interface PreparedSpecs {
  specs: Specs;
  provenance: ProvenanceMap;
  completeness: Completeness;
  warnings: SpecIssue[];
  errors: SpecIssue[];
}

/** Valide, nettoie et note une fiche. Ne lève pas d'erreur : c'est à l'appelant de décider (publication, brouillon). */
export function prepareSpecs(
  refs: SpecRefs,
  lot: { material: string; condition?: string | null; weightKg?: number | null },
  raw: { specs?: unknown; provenance?: unknown },
  opts: { enforceRequired: boolean; certifiedKeys?: Set<string>; hasConfirmedCertificate?: boolean },
): PreparedSpecs {
  const defs = defsFor(refs.defs, lot.material, lot.condition);
  const { specs, errors } = validateSpecs(defs, raw.specs ?? {}, { enforceRequired: opts.enforceRequired });
  const provenance = cleanProvenance(defs, specs, raw.provenance, opts.certifiedKeys ?? new Set());
  const completeness = computeCompleteness(defs, specs, provenance, { hasConfirmedCertificate: Boolean(opts.hasConfirmedCertificate), family: lot.material });
  const warnings = coherenceWarnings(defs, specs, { family: lot.material, grades: refs.grades, ranges: refs.ranges, weightKg: lot.weightKg ?? null });
  return { specs, provenance, completeness, warnings, errors };
}

/** Documents confirmés d'un lot : clés justifiées et présence d'un certificat matière. */
export async function certifiedInfo(lotId: string, q: Queryable) {
  const docs = await q.query<{ kind: string; justifies: string[] }>("select kind, justifies from lot_documents where lot_id = $1 and confirmed", [lotId]);
  const keys = new Set<string>();
  for (const d of docs) if (["certificat_3_1", "rapport_analyse", "certificat_conformite"].includes(d.kind)) for (const k of d.justifies) keys.add(k);
  return { certifiedKeys: keys, hasConfirmedCertificate: docs.some((d) => d.kind === "certificat_3_1" || d.kind === "rapport_analyse") };
}

interface LotSpecRow {
  id: string;
  material: string;
  condition: string;
  estimated_weight_kg: string;
  specs: Specs;
  spec_provenance: ProvenanceMap;
  spec_version: number;
}

/**
 * Enregistre la fiche d'un lot et crée une nouvelle version (lot_spec_versions). Retourne la fiche préparée,
 * les clés modifiées et si la modification est importante (notification des acheteurs intéressés).
 */
export async function saveLotSpecs(
  lotId: string,
  raw: { specs?: unknown; provenance?: unknown },
  opts: { enforceRequired: boolean; userId?: string | null },
  q: Queryable,
) {
  const lot = await q.one<LotSpecRow>("select id, material, condition, estimated_weight_kg, specs, spec_provenance, spec_version from lots where id = $1", [lotId]);
  if (!lot) throw new UserError("Lot introuvable.");
  const refs = await loadSpecRefs(q);
  const cert = await certifiedInfo(lotId, q);
  const p = prepareSpecs(refs, { material: lot.material, condition: lot.condition, weightKg: Number(lot.estimated_weight_kg) }, raw, { enforceRequired: opts.enforceRequired, ...cert });
  if (opts.enforceRequired && p.errors.length) throw new SpecError(p.errors);
  if (p.errors.length) throw new SpecError(p.errors, "Fiche technique invalide");
  const keys = changedKeys(lot.specs ?? {}, p.specs);
  const provChanged = JSON.stringify(lot.spec_provenance ?? {}) !== JSON.stringify(p.provenance);
  if (!keys.length && !provChanged && lot.spec_version > 0) return { prepared: p, changed: [] as string[], important: false, version: lot.spec_version };
  const version = lot.spec_version + 1;
  const defs = defsFor(refs.defs, lot.material, lot.condition);
  const important = lot.spec_version > 0 && isImportantChange(defs, keys);
  await q.query(
    `update lots set specs = $2, spec_provenance = $3, spec_version = $4, completeness = $5, spec_label = $6, spec_certified = $7, updated_at = now() where id = $1`,
    [lotId, JSON.stringify(p.specs), JSON.stringify(p.provenance), version, p.completeness.score, p.completeness.label, p.completeness.label === "certifiee"],
  );
  await q.query(
    `insert into lot_spec_versions(lot_id, version, specs, spec_provenance, completeness, spec_label, important_change, changed_keys, changed_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
    [lotId, version, JSON.stringify(p.specs), JSON.stringify(p.provenance), p.completeness.score, p.completeness.label, important, keys, opts.userId ?? null],
  );
  return { prepared: p, changed: keys, important, version };
}

/** Recalcule provenance, complétude et étiquette après l'ajout, la confirmation ou la suppression d'un document. */
export async function recomputeLotSpecs(lotId: string, q: Queryable, userId?: string | null) {
  const lot = await q.one<LotSpecRow>("select id, material, condition, estimated_weight_kg, specs, spec_provenance, spec_version from lots where id = $1", [lotId]);
  if (!lot) return null;
  return saveLotSpecs(lotId, { specs: lot.specs, provenance: lot.spec_provenance }, { enforceRequired: false, userId }, q);
}

/** Snapshot de la fiche pour une transaction (pièce contractuelle). */
export async function specSnapshot(lotId: string, q: Queryable) {
  const lot = await q.one<{ specs: Specs; spec_provenance: ProvenanceMap; spec_version: number; completeness: number; spec_label: string; material: string; grade: string | null; spec_designation: string | null; title: string }>(
    "select specs, spec_provenance, spec_version, completeness, spec_label, material, grade, spec_designation, title from lots where id = $1",
    [lotId],
  );
  if (!lot) return null;
  return {
    version: lot.spec_version,
    designation: lot.spec_designation ?? lot.grade,
    material: lot.material,
    title: lot.title,
    specs: lot.specs,
    provenance: lot.spec_provenance,
    completeness: lot.completeness,
    label: lot.spec_label,
    frozen_at: new Date().toISOString(),
  };
}
