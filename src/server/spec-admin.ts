import "server-only";
import * as XLSX from "xlsx";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { invalidateSpecRefs } from "./specs";
import { audit } from "./notify";
import { UserError } from "@/lib/errors";

/**
 * Administration des référentiels matières (K10) : définitions de champs, nuances de référence, plages plausibles,
 * questions de dangerosité. Chaque modification est validée (Zod), journalisée dans audit_log (avant / après)
 * et invalide le cache des référentiels. Aucune valeur n'est inventée : une ligne passe « validée » par décision humaine.
 */
export const SPEC_REF_TABLES = ["spec_field_definitions", "reference_grades", "plausibility_ranges", "hazard_questions"] as const;
export type SpecRefTable = (typeof SPEC_REF_TABLES)[number];

const FAMILY = z.enum(["commun", "acier", "inox", "aluminium", "cuivre_laiton", "bois", "plastique", "surstock", "autre"]);
const bound = z.object({ min: z.number().finite().nullable().optional(), max: z.number().finite().nullable().optional() });
const jsonish = <T extends z.ZodType>(schema: T) => z.preprocess((v) => (typeof v === "string" ? (v.trim() === "" ? undefined : JSON.parse(v)) : v), schema);
const textArr = z.preprocess((v) => (typeof v === "string" ? v.replace(/^\{|\}$/g, "").split(/[,;|]/).map((x) => x.trim().replace(/^"|"$/g, "")).filter(Boolean) : v), z.array(z.string().max(80)).max(40));
const boolish = z.preprocess((v) => (typeof v === "string" ? ["true", "t", "1", "oui", "on"].includes(v.trim().toLowerCase()) : v), z.boolean());
const numOrNull = z.preprocess((v) => (v === "" || v == null ? null : typeof v === "string" ? Number(v.replace(",", ".")) : v), z.number().finite().nullable());
const strOrNull = (max: number) => z.preprocess((v) => (v === "" || v == null ? null : v), z.string().trim().max(max).nullable());
const STATUS = z.enum(["a_valider", "valide"]);

export const SCHEMAS = {
  spec_field_definitions: z.object({
    family: FAMILY,
    key: z.string().regex(/^[a-z0-9_]{1,40}$/, "clé : minuscules, chiffres et _"),
    label_fr: z.string().trim().min(2).max(120),
    help_fr: strOrNull(500),
    type: z.enum(["text", "number", "range", "enum", "autocomplete", "boolean", "date", "percent", "multi", "composition"]),
    unit: strOrNull(20),
    input_units: textArr.default([]),
    level: z.enum(["required", "recommended", "optional"]),
    options: jsonish(z.array(z.object({ value: z.string().min(1).max(60), label: z.string().min(1).max(120) })).max(80)).default([]),
    validation: jsonish(z.object({ min: z.number().optional(), max: z.number().optional(), pattern: z.string().max(200).optional(), maxLength: z.number().int().optional(), requiredWhen: z.object({ key: z.string(), in: z.array(z.string()) }).optional() }).strict()).default({}),
    section: z.enum(["identification", "composition", "proprietes", "dimensions", "tracabilite", "conformite", "compatibilite"]),
    show_in_card: boolish.default(false),
    filterable: boolish.default(false),
    sensitive: boolish.default(false),
    ord: z.coerce.number().int().min(0).max(10000).default(0),
    status: STATUS.default("a_valider"),
    active: boolish.default(true),
  }),
  reference_grades: z.object({
    family: FAMILY,
    designation: z.string().trim().min(1).max(60),
    aliases: textArr.default([]),
    standard: strOrNull(80),
    number: strOrNull(30),
    composition: jsonish(z.record(z.string().regex(/^[A-Z][a-z]?$/), bound)).default({}),
    properties: jsonish(z.record(z.string().regex(/^[a-z0-9_]{1,40}$/), bound)).default({}),
    source: strOrNull(500),
    source_date: z.preprocess((v) => (v === "" || v == null ? null : v), z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable()),
    note: strOrNull(1000),
    status: STATUS.default("a_valider"),
  }),
  plausibility_ranges: z.object({
    family: FAMILY,
    key: z.string().regex(/^[a-z0-9_]{1,40}$/),
    min: numOrNull,
    max: numOrNull,
    unit: strOrNull(20),
    message: strOrNull(300),
    source: strOrNull(500),
    status: STATUS.default("a_valider"),
  }),
  hazard_questions: z.object({
    family: z.preprocess((v) => (v === "" ? null : v), FAMILY.nullable()),
    code: z.string().regex(/^[a-z0-9_]{1,40}$/),
    question: z.string().trim().min(5).max(300),
    ord: z.coerce.number().int().min(0).max(1000).default(0),
    active: boolish.default(true),
  }),
} satisfies Record<SpecRefTable, z.ZodType>;

const UNIQUE: Record<SpecRefTable, string[]> = {
  spec_field_definitions: ["family", "key"],
  reference_grades: ["family", "designation"],
  plausibility_ranges: ["family", "key"],
  hazard_questions: ["code"],
};
const JSON_COLS = new Set(["options", "validation", "composition", "properties"]);

/** Insère ou met à jour une ligne (clé naturelle), journalise avant / après. */
export async function upsertRef(table: SpecRefTable, raw: Record<string, unknown>, userId: string | undefined, q?: Queryable) {
  const row = SCHEMAS[table].parse(raw) as Record<string, unknown>;
  const db = q ?? (await getDb());
  const keys = UNIQUE[table];
  if (table === "plausibility_ranges" && row.min != null && row.max != null && (row.min as number) > (row.max as number)) throw new UserError("Minimum supérieur au maximum.");
  const before = await db.one<Record<string, unknown>>(`select * from ${table} where ${keys.map((k, i) => `${k} = $${i + 1}`).join(" and ")}`, keys.map((k) => row[k]));
  const cols = Object.keys(row);
  const vals = cols.map((c) => (JSON_COLS.has(c) ? JSON.stringify(row[c]) : row[c]));
  const updates = cols.filter((c) => !keys.includes(c)).map((c) => `${c} = excluded.${c}`);
  if (["spec_field_definitions", "reference_grades"].includes(table)) updates.push("updated_at = now()");
  await db.query(
    `insert into ${table} (${cols.join(", ")}) values (${cols.map((_, i) => `$${i + 1}`).join(", ")}) on conflict (${keys.join(", ")}) do update set ${updates.join(", ")}`,
    vals,
  );
  await audit(before ? "specref.update" : "specref.create", { userId, targetType: table, targetId: keys.map((k) => row[k]).join("/"), details: { before: before ? strip(before) : null, after: row }, q: db });
  invalidateSpecRefs();
}

export async function deleteRef(table: SpecRefTable, id: string, userId: string | undefined) {
  const db = await getDb();
  const before = await db.one<Record<string, unknown>>(`select * from ${table} where id = $1`, [z.string().uuid().parse(id)]);
  if (!before) throw new UserError("Ligne introuvable.");
  // Les définitions de champs ne sont jamais supprimées (des fiches existantes y font référence) : on les désactive.
  if (table === "spec_field_definitions") await db.query("update spec_field_definitions set active = false, updated_at = now() where id = $1", [id]);
  else await db.query(`delete from ${table} where id = $1`, [id]);
  await audit(table === "spec_field_definitions" ? "specref.deactivate" : "specref.delete", { userId, targetType: table, targetId: String(before.id), details: { before: strip(before) } });
  invalidateSpecRefs();
}

const strip = (r: Record<string, unknown>) => Object.fromEntries(Object.entries(r).filter(([k]) => !["id", "created_at", "updated_at"].includes(k)));

/** Import CSV (séparateur ; ou ,) : tout ou rien, erreurs ligne par ligne. */
export async function importRefCsv(table: SpecRefTable, buf: Buffer, userId: string | undefined): Promise<{ count: number; errors: string[] }> {
  const text = buf.toString("utf8").replace(/^﻿/, "");
  const wb = XLSX.read(text, { type: "string", FS: text.split("\n")[0].includes(";") ? ";" : "," });
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[wb.SheetNames[0]], { defval: "", raw: false }).slice(0, 2000);
  const errors: string[] = [];
  const parsed = rows.map((r, i) => {
    const clean = Object.fromEntries(Object.entries(r).filter(([k]) => !["id", "created_at", "updated_at"].includes(k)));
    const res = SCHEMAS[table].safeParse(clean);
    if (!res.success) errors.push(`Ligne ${i + 2} : ${res.error.issues.map((x) => `${x.path.join(".")} ${x.message}`).join(" ; ")}`);
    return clean;
  });
  if (errors.length) return { count: 0, errors: errors.slice(0, 50) };
  const db = await getDb();
  await db.tx(async (q) => {
    for (const r of parsed) await upsertRef(table, r, userId, q);
  });
  return { count: parsed.length, errors: [] };
}

/** Colonne « date » : le pilote la lit à minuit heure locale ; on reformate en local pour ne pas décaler d'un jour. */
const ymd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

export async function exportRefCsv(table: SpecRefTable): Promise<string> {
  const rows = await (await getDb()).query<Record<string, unknown>>(`select * from ${table} order by 2, 3`);
  const cols = rows.length ? Object.keys(rows[0]).filter((c) => !["created_at", "updated_at"].includes(c)) : Object.keys(SCHEMAS[table].shape);
  const esc = (v: unknown) => `"${(v == null ? "" : v instanceof Date ? ymd(v) : Array.isArray(v) && typeof v[0] !== "object" ? v.join(",") : typeof v === "object" ? JSON.stringify(v) : String(v)).replace(/"/g, '""')}"`;
  return "﻿" + [cols.map(esc).join(";"), ...rows.map((r) => cols.map((c) => esc(r[c])).join(";"))].join("\r\n");
}
