import { describe, expect, it } from "vitest";
import { INITIAL_FIELD_DEFINITIONS, INITIAL_GRADES, INITIAL_RANGES } from "@/server/specs-data";
import {
  changedKeys,
  cleanProvenance,
  coherenceWarnings,
  compatibility,
  computeCompleteness,
  convertUnit,
  defsFor,
  designationOf,
  findGrade,
  isImportantChange,
  isRequired,
  validateSpecs,
  type FieldDef,
  type RefGrade,
} from "@/lib/specs";

const grades = INITIAL_GRADES.map((g) => ({ status: "a_valider", properties: {}, aliases: [], composition: {}, number: null, standard: null, source: null, ...g })) as RefGrade[];
const acier = defsFor(INITIAL_FIELD_DEFINITIONS, "acier");
const bois = defsFor(INITIAL_FIELD_DEFINITIONS, "bois");
const def = (p: Partial<FieldDef> & Pick<FieldDef, "key" | "type">): FieldDef => ({
  family: "commun", label_fr: p.key, help_fr: null, unit: null, input_units: [], level: "optional", options: [], validation: {}, section: "identification",
  show_in_card: false, filterable: false, sensitive: false, ord: 0, ...p,
});

describe("Définitions", () => {
  it("defsFor : champs communs + famille, sans doublon de clé", () => {
    const keys = acier.map((d) => d.key);
    expect(new Set(keys).size).toBe(keys.length);
    expect(keys).toContain("nuance");
    expect(keys).not.toContain("finition_inox");
  });
  it("defsFor : surstock ajouté pour la matière neuve non utilisée", () => {
    const base = defsFor(INITIAL_FIELD_DEFINITIONS, "acier").length;
    expect(defsFor(INITIAL_FIELD_DEFINITIONS, "acier", "neuf_non_utilise").length).toBeGreaterThanOrEqual(base);
  });
  it("chaque famille a au moins un champ obligatoire et toutes les valeurs restent « à valider »", () => {
    for (const fam of ["acier", "inox", "aluminium", "cuivre_laiton", "bois", "plastique", "autre"]) expect(defsFor(INITIAL_FIELD_DEFINITIONS, fam).some((d) => d.level === "required")).toBe(true);
    expect(grades.every((g) => g.status === "a_valider")).toBe(true);
  });
  it("obligatoire conditionnel (requiredWhen)", () => {
    const d = def({ key: "x", type: "text", validation: { requiredWhen: { key: "y", in: ["oui"] } } });
    expect(isRequired(d, {})).toBe(false);
    expect(isRequired(d, { y: "oui" })).toBe(true);
  });
  it("conversion d'unités", () => {
    expect(convertUnit(2, "m", "mm")).toBe(2000);
    expect(convertUnit(15, "cm", "mm")).toBe(150);
  });
});

describe("Validation", () => {
  const defs = [
    def({ key: "ep", type: "range", validation: { min: 0, max: 500 }, level: "required" }),
    def({ key: "n", type: "number" }),
    def({ key: "pct", type: "percent" }),
    def({ key: "e", type: "enum", options: [{ value: "a", label: "A" }] }),
    def({ key: "comp", type: "composition" }),
    def({ key: "d", type: "date" }),
  ];
  it("nettoie : clés inconnues ignorées, virgule décimale acceptée", () => {
    const r = validateSpecs(defs, { ep: { min: 1, max: 3 }, n: "2,5", inconnu: "x" }, { enforceRequired: true });
    expect(r.errors).toEqual([]);
    expect(r.specs).toEqual({ ep: { min: 1, max: 3 }, n: 2.5 });
  });
  it("refuse bornes inversées, hors bornes, énumération inconnue, pourcentage > 100, symbole chimique invalide, date mal formée", () => {
    const r = validateSpecs(defs, { ep: { min: 5, max: 1 }, pct: 120, e: "z", comp: { cr: { max: 1 } }, d: "10/12/2026" }, { enforceRequired: false });
    expect(r.errors.map((e) => e.key).sort()).toEqual(["comp", "d", "e", "ep", "pct"]);
    const r2 = validateSpecs(defs, { ep: { min: 1, max: 900 } }, { enforceRequired: false });
    expect(r2.errors[0].key).toBe("ep");
  });
  it("champ obligatoire manquant uniquement si enforceRequired", () => {
    expect(validateSpecs(defs, {}, { enforceRequired: false }).errors).toEqual([]);
    expect(validateSpecs(defs, {}, { enforceRequired: true }).errors.map((e) => e.key)).toEqual(["ep"]);
  });
});

describe("Provenance", () => {
  const specs = { nuance: "S235JR", limite_elastique: { min: 235 }, epaisseur: { min: 2, max: 2 } };
  it("« certificat » redescend à « déclaré » sans document confirmé qui justifie le champ", () => {
    const p = cleanProvenance(acier, specs, { nuance: "certificat", limite_elastique: "certificat" }, new Set(["nuance"]));
    expect(p.nuance).toBe("certificat");
    expect(p.limite_elastique).toBe("declare");
  });
  it("provenance uniquement pour les champs sensibles renseignés ; valeur inconnue → déclaré", () => {
    const p = cleanProvenance(acier, specs, { epaisseur: "certificat", nuance: "nimporte" }, new Set());
    expect(p.epaisseur).toBeUndefined();
    expect(p.nuance).toBe("declare");
  });
});

describe("Complétude", () => {
  const full = Object.fromEntries(acier.filter((d) => d.level === "required").map((d) => [d.key, d.type === "range" ? { min: 1, max: 2 } : d.type === "percent" || d.type === "number" ? 10 : d.type === "multi" ? ["x"] : d.type === "composition" ? { C: { max: 0.1 } } : d.type === "boolean" ? true : "x"]));
  it("fiche vide : score 0, étiquette de base, champs obligatoires listés", () => {
    const c = computeCompleteness(acier, {}, {}, { hasConfirmedCertificate: false });
    expect(c.score).toBe(0);
    expect(c.label).toBe("base");
    expect(c.missingRequired.length).toBe(acier.filter((d) => d.level === "required").length);
    expect(c.suggestions.length).toBeGreaterThan(0);
  });
  it("une valeur certifiée pèse plus qu'une valeur déclarée", () => {
    const withSens = { ...full, composition: { C: { max: 0.1 } }, limite_elastique: { min: 235 }, resistance_traction: { min: 360, max: 510 }, allongement: 26 };
    const sens = Object.fromEntries(acier.filter((d) => d.sensitive && withSens[d.key as keyof typeof withSens] != null).map((d) => [d.key, "certificat" as const]));
    const declared = computeCompleteness(acier, withSens, {}, { hasConfirmedCertificate: false });
    const certified = computeCompleteness(acier, withSens, sens, { hasConfirmedCertificate: true });
    expect(certified.score).toBeGreaterThan(declared.score);
    expect(certified.missingRequired).toEqual([]);
  });
  it("famille « autre » : jamais au-delà de l'étiquette de base", () => {
    const autre = defsFor(INITIAL_FIELD_DEFINITIONS, "autre");
    expect(computeCompleteness(autre, {}, {}, { hasConfirmedCertificate: true, family: "autre" }).limited).toBe(true);
  });
});

describe("Cohérence", () => {
  it("retrouve une nuance par alias, sans tenir compte de la casse", () => {
    expect(findGrade(grades, "acier", "s235")?.designation).toBe("S235JR");
    expect(findGrade(grades, "acier", "XYZ")).toBeNull();
    expect(designationOf({ nuance: "S235JR" })).toBe("S235JR");
  });
  it("composition hors plage normative → alerte", () => {
    const w = coherenceWarnings(acier, { nuance: "S235JR", composition: { C: { min: 0.4, max: 0.5 } } }, { family: "acier", grades, ranges: INITIAL_RANGES });
    expect(w.some((x) => x.key === "composition")).toBe(true);
    const ok = coherenceWarnings(acier, { nuance: "S235JR", composition: { C: { max: 0.12 } } }, { family: "acier", grades, ranges: INITIAL_RANGES });
    expect(ok.some((x) => x.key === "composition")).toBe(false);
  });
  it("humidité du bois implausible → alerte", () => {
    expect(coherenceWarnings(bois, { humidite: 250 }, { family: "bois", grades, ranges: INITIAL_RANGES }).some((x) => x.key === "humidite")).toBe(true);
  });
  it("poids incompatible avec volume × densité → alerte", () => {
    // 10 tôles 2 × 1000 × 2000 mm ≈ 40 L d'acier ≈ 310 à 325 kg ; 5 t déclarées = incohérent.
    const s = { epaisseur: { min: 2, max: 2 }, largeur: { min: 1000, max: 1000 }, longueur: { min: 2000, max: 2000 }, nombre_pieces: 10 };
    expect(coherenceWarnings(acier, s, { family: "acier", grades, ranges: INITIAL_RANGES, weightKg: 5000 }).some((x) => x.key === "poids")).toBe(true);
    expect(coherenceWarnings(acier, s, { family: "acier", grades, ranges: INITIAL_RANGES, weightKg: 320 }).some((x) => x.key === "poids")).toBe(false);
  });
});

describe("Compatibilité avec un cahier des charges", () => {
  const lot = { material: "acier", specs: { nuance: "S235JR", epaisseur: { min: 2, max: 3 }, surface: "brut" }, spec_certified: false, completeness: 80, estimated_weight_kg: 500 };
  it("conforme quand tous les critères sont satisfaits", () => {
    expect(compatibility(acier, { material: "acier", criteria: { grades: ["S235"], ranges: { epaisseur: { min: 1, max: 5 } } } }, lot).verdict).toBe("conforme");
  });
  it("non conforme : autre matière, nuance refusée, plage disjointe, certificat absent", () => {
    expect(compatibility(acier, { material: "inox", criteria: {} }, lot).verdict).toBe("non_conforme");
    expect(compatibility(acier, { material: "acier", criteria: { grades: ["S355"] } }, lot).verdict).toBe("non_conforme");
    expect(compatibility(acier, { material: "acier", criteria: { ranges: { epaisseur: { min: 5 } } } }, lot).verdict).toBe("non_conforme");
    expect(compatibility(acier, { material: "acier", criteria: { certificate_required: true } }, lot).verdict).toBe("non_conforme");
  });
  it("à vérifier : valeur non renseignée ou plage en partie hors critère", () => {
    expect(compatibility(acier, { material: "acier", criteria: { ranges: { largeur: { min: 100 } } } }, lot).verdict).toBe("a_verifier");
    expect(compatibility(acier, { material: "acier", criteria: { ranges: { epaisseur: { min: 2.5 } } } }, lot).verdict).toBe("a_verifier");
  });
  it("valeurs exclues / exigées", () => {
    expect(compatibility(acier, { material: "acier", criteria: { exclude: { surface: ["brut"] } } }, lot).verdict).toBe("non_conforme");
    expect(compatibility(acier, { material: "acier", criteria: { require: { surface: ["brut"] } } }, lot).verdict).toBe("conforme");
  });
});

describe("Versions", () => {
  it("détecte les clés modifiées et l'importance de la modification", () => {
    const k = changedKeys({ nuance: "S235JR", usage_commentaire: "a" }, { nuance: "S355J2", usage_commentaire: "a" });
    expect(k).toEqual(["nuance"]);
    expect(isImportantChange(acier, k)).toBe(true);
    expect(isImportantChange(acier, ["usage_commentaire"])).toBe(false);
  });
});
