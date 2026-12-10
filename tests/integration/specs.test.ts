import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot } from "@/server/lots";
import { SpecError } from "@/server/specs";
import { startPurchase } from "@/server/transactions";

let db: Db;

async function makeOrg(name: string, sell: boolean) {
  return (await db.one<{ id: string }>(
    "insert into organizations(name, lat, lng, can_sell, can_buy, address, city) values ($1,48.58,7.75,$2,$3,'1 rue Test','Testville') returning id",
    [name, sell, !sell],
  ))!.id;
}

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
});

describe("Fiche technique à la création d'un lot", () => {
  it("les référentiels sont copiés en base (définitions, nuances, questions de dangerosité)", async () => {
    const n = await db.one<{ d: number; g: number; h: number }>(
      "select (select count(*)::int from spec_field_definitions) d, (select count(*)::int from reference_grades) g, (select count(*)::int from hazard_questions) h",
    );
    expect(n!.d).toBeGreaterThan(50);
    expect(n!.g).toBeGreaterThan(5);
    expect(n!.h).toBeGreaterThanOrEqual(6);
  });

  it("publication avec contrôle : fiche obligatoire incomplète → refus détaillé", async () => {
    const seller = await makeOrg("Vendeur fiche incomplète", true);
    const err = await createLot(seller, { material: "acier", estimated_weight_kg: 500, price_per_t_eur: 300, non_dangerous: true }, { source: "photo", enforceSpecs: true }, db).catch((e) => e);
    expect(err).toBeInstanceOf(SpecError);
    expect((err as SpecError).issues.some((i) => i.key === "nuance")).toBe(true);
  });

  it("une réponse « oui » à une question de dangerosité bloque la publication, même brouillon", async () => {
    const seller = await makeOrg("Vendeur lot dangereux", true);
    await expect(
      createLot(seller, { material: "bois", estimated_weight_kg: 500, price_per_t_eur: 100, publish: false, hazard_answers: { amiante: "oui" } }, { source: "manuel" }, db),
    ).rejects.toThrow(/non dangereux/);
  });

  it("brouillon manuel : fiche enregistrée en version 1, désignation indexée, certificat sans document → « déclaré »", async () => {
    const seller = await makeOrg("Vendeur fiche partielle", true);
    const lot = await createLot(
      seller,
      { material: "acier", estimated_weight_kg: 400, price_per_t_eur: 300, publish: false, specs: { nuance: "S235JR", epaisseur: { min: 2, max: 3 } }, spec_provenance: { nuance: "certificat" } },
      { source: "manuel" },
      db,
    );
    const row = await db.one<{ spec_designation: string; spec_thickness_min_mm: number; spec_provenance: Record<string, string>; completeness: number; spec_label: string }>(
      "select spec_designation, spec_thickness_min_mm, spec_provenance, completeness, spec_label from lots where id=$1",
      [lot.id],
    );
    expect(row!.spec_designation).toBe("S235JR");
    expect(Number(row!.spec_thickness_min_mm)).toBe(2);
    expect(row!.spec_provenance.nuance).toBe("declare");
    expect(row!.completeness).toBeGreaterThan(0);
    expect(row!.spec_label).toBe("base");
    const v = await db.query<{ version: number }>("select version from lot_spec_versions where lot_id=$1", [lot.id]);
    expect(v.map((x) => x.version)).toEqual([1]);
  });

  it("valeur hors bornes refusée même en brouillon", async () => {
    const seller = await makeOrg("Vendeur valeur absurde", true);
    await expect(
      createLot(seller, { material: "acier", estimated_weight_kg: 400, price_per_t_eur: 300, publish: false, specs: { epaisseur: { min: 5, max: 1 } } }, { source: "manuel" }, db),
    ).rejects.toBeInstanceOf(SpecError);
  });
});

describe("Fiche figée à la commande", () => {
  it("la transaction conserve une copie de la fiche (version et valeurs) au moment de l'achat", async () => {
    const seller = await makeOrg("Vendeur fiche figée", true);
    const buyer = await makeOrg("Acheteur fiche figée", false);
    const user = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
    const lot = await createLot(
      seller,
      { material: "acier", estimated_weight_kg: 1000, price_per_t_eur: 300, specs: { nuance: "S235JR" } },
      { source: "manuel", seedPhotos: await testPhotos(db) },
      db,
    );
    const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: buyer, userId: user, logistics: "enlevement" });
    const t = await db.one<{ spec_snapshot: { specs: Record<string, unknown>; version: number }; spec_version: number }>("select spec_snapshot, spec_version from transactions where id=$1", [tx.id]);
    expect(t!.spec_version).toBe(1);
    expect(t!.spec_snapshot.specs.nuance).toBe("S235JR");
    // Une modification ultérieure de la fiche ne touche pas la copie figée.
    await db.query("update lots set specs = specs || '{\"nuance\":\"S355J2\"}'::jsonb where id=$1", [lot.id]);
    const t2 = await db.one<{ spec_snapshot: { specs: Record<string, unknown> } }>("select spec_snapshot from transactions where id=$1", [tx.id]);
    expect(t2!.spec_snapshot.specs.nuance).toBe("S235JR");
  });
});

describe("Import Excel et API : mêmes règles que le formulaire", () => {
  it("colonnes de fiche reconnues (clé, plage min/max, composition, liste par libellé) ; ligne incomplète → brouillon avec avertissement", async () => {
    const { previewRows, suggestMapping, templateWorkbook } = await import("@/server/importer");
    const { loadSpecRefs } = await import("@/server/specs");
    const refs = await loadSpecRefs(db);
    const rows: Record<string, string>[] = [
      { matiere: "acier", poids_kg: "800", nuance: "S235JR", epaisseur_min: "2", epaisseur_max: "3", composition_C_max: "0,12", non_dangereux: "oui" },
      { matiere: "acier", poids_kg: "800", epaisseur_min: "9", epaisseur_max: "1" },
    ];
    const res = previewRows(rows, suggestMapping(Object.keys(rows[0])), refs);
    const specs = res[0].input!.specs as Record<string, unknown>;
    expect(specs.nuance).toBe("S235JR");
    expect(specs.epaisseur).toEqual({ min: 2, max: 3 });
    expect(specs.composition).toEqual({ C: { max: 0.12 } });
    expect(res[0].input!.non_dangerous).toBe(true);
    expect(res[0].ok).toBe(true);
    expect(res[0].warnings![0]).toMatch(/brouillon/);
    expect(res[1].ok).toBe(false);
    const XLSX = await import("xlsx");
    const wb = XLSX.read(templateWorkbook("bois", refs), { type: "buffer" });
    expect(wb.SheetNames).toEqual(["Lots", "Aide", "Listes"]);
    const header = XLSX.utils.sheet_to_json<string[]>(wb.Sheets.Lots, { header: 1 })[0];
    expect(header).toContain("humidite");
    expect(header).toContain("epaisseur_min");
  });

  it("import : une ligne sans fiche complète est créée en brouillon au lieu d'être refusée", async () => {
    const { commitImport } = await import("@/server/importer");
    const seller = await makeOrg("Vendeur import fiche", true);
    const r = await commitImport(seller, "t.csv", [{ matiere: "bois", poids_kg: "300", prix_eur_t: "100" }], { matiere: "matiere", poids_kg: "poids_kg", prix_eur_t: "prix_eur_t" }, "all_or_nothing");
    expect(r.imported).toBe(1);
    expect(r.drafts).toBe(1);
  });

  it("OpenAPI : un schéma de fiche par famille, champs obligatoires listés", async () => {
    const { openapiSpec } = await import("@/lib/openapi");
    const { loadSpecRefs } = await import("@/server/specs");
    const spec = openapiSpec("https://x", (await loadSpecRefs(db)).defs) as { components: { schemas: Record<string, { required?: string[]; properties?: Record<string, unknown> }> } };
    expect(spec.components.schemas.Specs_acier.required).toContain("nuance");
    expect(spec.components.schemas.Specs_bois.properties).toHaveProperty("humidite");
  });
});

describe("Référentiels matières (admin)", () => {
  it("modification validée et journalisée ; export CSV réimportable ; import invalide = tout ou rien", async () => {
    const { upsertRef, exportRefCsv, importRefCsv } = await import("@/server/spec-admin");
    await upsertRef("plausibility_ranges", { family: "aluminium", key: "humidite", min: "0", max: "5", unit: "%", message: "Test", source: "", status: "a_valider" }, undefined, db);
    const log = await db.one<{ n: number }>("select count(*)::int n from audit_log where action like 'specref.%' and target_id = 'aluminium/humidite'");
    expect(log!.n).toBeGreaterThanOrEqual(1);
    await expect(upsertRef("plausibility_ranges", { family: "aluminium", key: "humidite", min: "9", max: "1" }, undefined, db)).rejects.toThrow(/Minimum/);
    await expect(upsertRef("reference_grades", { family: "acier", designation: "X", composition: '{"carbone":{"max":1}}' }, undefined, db)).rejects.toThrow();
    const csv = await exportRefCsv("reference_grades");
    const before = await db.one<{ n: number }>("select count(*)::int n from reference_grades");
    const r = await importRefCsv("reference_grades", Buffer.from(csv), undefined);
    expect(r.errors).toEqual([]);
    expect(r.count).toBe(before!.n);
    const bad = await importRefCsv("reference_grades", Buffer.from("family;designation\nmetal_inconnu;Z1\n"), undefined);
    expect(bad.count).toBe(0);
    expect(bad.errors[0]).toMatch(/Ligne 2/);
  });
});
