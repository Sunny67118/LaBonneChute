import "server-only";
import { z } from "zod";
import { getDb } from "./db";
import { loadSpecRefs } from "./specs";
import { compatibility, defsFor, type RequirementCriteria, type Verdict } from "@/lib/specs";
import { MATERIALS } from "@/lib/format";
import { UserError } from "@/lib/errors";

/** Cahiers des charges acheteur (K8.5) : critères structurés, comparés aux fiches techniques des lots. */
export const MAX_REQUIREMENTS_PER_ORG = 30;

const bound = z
  .object({ min: z.number().finite().nullable().optional(), max: z.number().finite().nullable().optional() })
  .refine((b) => b.min != null || b.max != null, "borne vide")
  .refine((b) => b.min == null || b.max == null || b.min <= b.max, "minimum supérieur au maximum");
const values = z.array(z.string().trim().min(1).max(80)).min(1).max(30);
const key = z.string().regex(/^[a-z0-9_]{1,40}$/);

export const CriteriaSchema = z
  .object({
    grades: z.array(z.string().trim().min(1).max(40)).max(20).optional(),
    ranges: z.record(key, bound).optional(),
    exclude: z.record(key, values).optional(),
    require: z.record(key, values).optional(),
    certificate_required: z.boolean().optional(),
    min_completeness: z.number().int().min(0).max(100).optional(),
    min_quantity_kg: z.number().positive().max(1e7).optional(),
  })
  .strict();

export const RequirementSchema = z.object({
  name: z.string().trim().min(2, "Nom trop court").max(80),
  material: z.enum(MATERIALS.map((m) => m.code) as [string, ...string[]]),
  criteria: CriteriaSchema,
  quantity_kg: z.number().positive().max(1e7).nullable(),
  frequency: z.enum(["ponctuel", "hebdomadaire", "mensuel", "trimestriel"]).nullable(),
});
export type RequirementInput = z.infer<typeof RequirementSchema>;

export interface RequirementRow {
  id: string;
  name: string;
  material: string;
  criteria: RequirementCriteria;
  quantity_kg: string | null;
  frequency: string | null;
  active: boolean;
  created_at: string;
}

/** Ne garde que les clés de critères qui existent pour la matière (évite des critères orphelins). */
async function checkKeys(input: RequirementInput) {
  const refs = await loadSpecRefs();
  const keys = new Set(defsFor(refs.defs, input.material).map((d) => d.key));
  const c = input.criteria;
  for (const group of [c.ranges, c.exclude, c.require])
    for (const k of Object.keys(group ?? {})) if (!keys.has(k)) throw new UserError(`Critère inconnu pour cette matière : ${k}`);
}

export async function saveRequirement(orgId: string, input: RequirementInput, id?: string): Promise<string> {
  await checkKeys(input);
  const db = await getDb();
  const args = [input.name, input.material, JSON.stringify(input.criteria), input.quantity_kg, input.frequency];
  if (id) {
    const row = await db.one<{ id: string }>(
      "update buyer_requirements set name=$3, material=$4, criteria=$5, quantity_kg=$6, frequency=$7, updated_at=now() where id=$1 and organization_id=$2 returning id",
      [id, orgId, ...args],
    );
    if (!row) throw new UserError("Cahier des charges introuvable.");
    return row.id;
  }
  const n = await db.one<{ n: number }>("select count(*)::int n from buyer_requirements where organization_id=$1", [orgId]);
  if ((n?.n ?? 0) >= MAX_REQUIREMENTS_PER_ORG) throw new UserError(`Maximum ${MAX_REQUIREMENTS_PER_ORG} cahiers des charges.`);
  const row = await db.one<{ id: string }>(
    "insert into buyer_requirements (organization_id, name, material, criteria, quantity_kg, frequency) values ($1,$2,$3,$4,$5,$6) returning id",
    [orgId, ...args],
  );
  return row!.id;
}

export async function listRequirements(orgId: string): Promise<RequirementRow[]> {
  const db = await getDb();
  return db.query<RequirementRow>("select id, name, material, criteria, quantity_kg, frequency, active, created_at from buyer_requirements where organization_id=$1 order by created_at desc", [orgId]);
}

/** Nombre de lots publiés par verdict pour un cahier des charges (calcul applicatif, borné à 500 lots de la matière). */
export async function countCompatible(req: Pick<RequirementRow, "material" | "criteria">): Promise<Record<Verdict, number>> {
  const db = await getDb();
  const refs = await loadSpecRefs();
  const lots = await db.query<{ material: string; condition: string; specs: Record<string, unknown>; grade: string | null; spec_certified: boolean; completeness: number; estimated_weight_kg: string }>(
    "select material, condition, specs, grade, spec_certified, completeness, estimated_weight_kg from lots where status='publie' and material=$1 order by published_at desc limit 500",
    [req.material],
  );
  const out: Record<Verdict, number> = { conforme: 0, a_verifier: 0, non_conforme: 0 };
  for (const l of lots) out[compatibility(defsFor(refs.defs, l.material, l.condition), req, l).verdict]++;
  return out;
}
