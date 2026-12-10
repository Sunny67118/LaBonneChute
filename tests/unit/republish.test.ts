import { describe, expect, it } from "vitest";
import { NEVER_COPIED_SPEC_KEYS, isPurchasable, pendingChecks, priceDelta, republishInput, type SourceLot } from "@/lib/republish";

const src: SourceLot = {
  reference: "LOT-1",
  title: "Chutes S235 8-12 mm",
  material: "acier",
  form: "tôle",
  grade: "S235JR",
  condition: "chute_propre",
  dimensions: null,
  packaging: "Palette",
  description: "Chutes de découpe laser",
  estimated_weight_kg: "1200",
  price_per_t_cents: "42000",
  legal_qualification: "sous_produit",
  pickup_address: null,
  external_ref: "ART-1",
  specs: { nuance: "S235JR", numero_coulee: "C123", numero_lot: "L9", date_mesure_humidite: "2026-01-01", epaisseur: { min: 8, max: 12 } },
  spec_provenance: { nuance: "certificat", epaisseur: "declare" },
};

describe("Règles de copie (remise en vente)", () => {
  it("reprend la fiche, vide les champs de traçabilité du lot physique, ne publie jamais", () => {
    const { input } = republishInput(src, { hasDocuments: false });
    for (const k of NEVER_COPIED_SPEC_KEYS) expect(input.specs).not.toHaveProperty(k);
    expect(input.specs.nuance).toBe("S235JR");
    expect(input.specs.epaisseur).toEqual({ min: 8, max: 12 });
    expect(input.publish).toBe(false);
    expect(input.description).toBe(src.description);
    expect(input).not.toHaveProperty("actual_weight_kg");
    expect(input).not.toHaveProperty("non_dangerous");
  });
  it("« Certificat joint » redescend à « déclaré » : un certificat ne vaut pas pour un nouveau lot", () => {
    const { input } = republishInput(src, { hasDocuments: true });
    expect(input.spec_provenance.nuance).toBe("declare");
    expect(input.spec_provenance.epaisseur).toBe("declare");
  });
  it("tout reste à confirmer ; documents seulement s'il y en avait ; valeurs précédentes conservées pour l'affichage", () => {
    const a = republishInput(src, { hasDocuments: true }).checks;
    expect(pendingChecks(a)).toEqual(["photos", "quantity", "price", "documents"]);
    const b = republishInput(src, { hasDocuments: false }).checks;
    expect(pendingChecks(b)).toEqual(["photos", "quantity", "price"]);
    expect(b.previous).toEqual({ weight_kg: 1200, price_per_t_cents: 42000, source_reference: "LOT-1" });
  });
  it("les surcharges (API) remplacent les valeurs reprises", () => {
    const { input } = republishInput(src, { hasDocuments: false, overrides: { estimated_weight_kg: 800 } });
    expect(input.estimated_weight_kg).toBe(800);
  });
});

describe("Achat d'un dépôt programmé", () => {
  const now = new Date("2026-12-10T12:00:00Z");
  it("non achetable avant la date, achetable ensuite ; jamais hors statut publié", () => {
    expect(isPurchasable({ status: "publie", available_from: "2026-12-15T06:00:00Z" }, now)).toBe(false);
    expect(isPurchasable({ status: "publie", available_from: "2026-12-01T06:00:00Z" }, now)).toBe(true);
    expect(isPurchasable({ status: "publie", available_from: null }, now)).toBe(true);
    expect(isPurchasable({ status: "brouillon" }, now)).toBe(false);
  });
  it("écart de prix de référence en %", () => {
    expect(priceDelta(400, 460)).toBe(15);
    expect(priceDelta(0, 460)).toBeNull();
  });
});
