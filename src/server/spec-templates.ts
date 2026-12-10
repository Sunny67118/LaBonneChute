import "server-only";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { UserError } from "@/lib/errors";
import type { LastLotSpecs, SpecTemplate } from "@/components/declare-flow";

/** Fiches modèles (« Mes matières habituelles ») et dernière fiche par famille : préremplissage de la dépose. */
export async function loadDeclareContext(orgId: string, q?: Queryable): Promise<{ templates: SpecTemplate[]; lastSpecs: LastLotSpecs }> {
  const db = q ?? (await getDb());
  const templates = await db.query<SpecTemplate>(
    "select id, name, material, form, grade, condition, packaging, specs, spec_provenance from spec_templates where organization_id = $1 order by updated_at desc limit 50",
    [orgId],
  );
  const last = await db.query<{ material: string; reference: string; spec_designation: string | null; form: string | null; grade: string | null; condition: string; specs: Record<string, unknown>; spec_provenance: Record<string, string> }>(
    `select distinct on (material) material, reference, spec_designation, form, grade, condition, specs, spec_provenance
     from lots where seller_org_id = $1 and specs <> '{}'::jsonb order by material, created_at desc`,
    [orgId],
  );
  const lastSpecs: LastLotSpecs = {};
  for (const l of last) {
    // Jamais repris : numéros de lot / coulée, mesure d'humidité datée (propres à chaque lot), provenance « certificat ».
    const specs = { ...l.specs };
    for (const k of ["numero_lot", "numero_coulee", "numero_lot_presse", "date_mesure_humidite"]) delete specs[k];
    const prov = Object.fromEntries(Object.entries(l.spec_provenance).map(([k, v]) => [k, v === "certificat" ? "declare" : v])) as SpecTemplate["spec_provenance"];
    lastSpecs[l.material] = { reference: l.reference, designation: l.spec_designation, form: l.form, grade: l.grade, condition: l.condition, specs, spec_provenance: prov };
  }
  return { templates, lastSpecs };
}

const TemplateSchema = z.object({
  name: z.string().trim().min(2, "Nom de modèle trop court").max(80),
  material: z.string().max(40),
  form: z.string().max(60).nullable().optional(),
  grade: z.string().max(80).nullable().optional(),
  condition: z.string().max(40).nullable().optional(),
  packaging: z.string().max(200).nullable().optional(),
  specs: z.record(z.string(), z.unknown()),
  spec_provenance: z.record(z.string(), z.string()),
});

export async function saveTemplate(orgId: string, raw: unknown, q?: Queryable) {
  const t = TemplateSchema.parse(raw);
  const db = q ?? (await getDb());
  const n = await db.one<{ n: number }>("select count(*)::int as n from spec_templates where organization_id = $1", [orgId]);
  if ((n?.n ?? 0) >= 50) throw new UserError("50 fiches modèles au maximum : supprimez-en une.");
  const specs = { ...t.specs };
  for (const k of ["numero_lot", "numero_coulee", "numero_lot_presse", "date_mesure_humidite"]) delete specs[k];
  const prov = Object.fromEntries(Object.entries(t.spec_provenance).map(([k, v]) => [k, v === "certificat" ? "declare" : v]));
  return db.one<{ id: string }>(
    `insert into spec_templates(organization_id, name, material, form, grade, condition, packaging, specs, spec_provenance)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9) returning id`,
    [orgId, t.name, t.material, t.form ?? null, t.grade ?? null, t.condition ?? null, t.packaging ?? null, JSON.stringify(specs), JSON.stringify(prov)],
  );
}
