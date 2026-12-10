import { describe, expect, it } from "vitest";
import { fold, keywordScore, lotSearchText, queryTerms, stem } from "@/lib/search-lexicon";

describe("Lexique de la recherche intelligente", () => {
  it("normalise accents et ponctuation, ignore les mots vides", () => {
    expect(fold("Étagère d'atelier — Chêne !")).toBe("etagere d atelier chene");
    expect(queryTerms("de quoi fabriquer une étagère pour l'atelier")).toEqual(["etagere", "atelier"]);
  });
  it("rapproche pluriels et dérivés", () => {
    expect(stem("soudure")).toBe(stem("souder"));
    expect(stem("etageres")).toBe(stem("etagere"));
    expect(stem("raccords")).toBe(stem("raccord"));
  });
  it("ajoute les usages : PMMA → vitrine, laiton → plomberie", () => {
    expect(lotSearchText({ title: "Plastique — plaque PMMA (100 kg)", material: "plastique", form: "plaque", grade: "PMMA" })).toMatch(/vitrine/);
    expect(lotSearchText({ title: "Cuivre / laiton — barre CuZn39Pb3", material: "cuivre_laiton", form: "barre", grade: "CuZn39Pb3" })).toMatch(/plomberie/);
  });
  it("réserve les usages structurels aux métaux (un tube PVC n'est pas un châssis)", () => {
    expect(lotSearchText({ title: "Acier — tube S235", material: "acier", form: "tube", grade: "S235" })).toMatch(/châssis/);
    expect(lotSearchText({ title: "Plastique — tube PVC", material: "plastique", form: "tube", grade: "PVC" })).not.toMatch(/châssis/);
  });
  it("score de mots-clés : part des termes retrouvés", () => {
    const text = lotSearchText({ title: "Cuivre / laiton — tube Cu-DHP", material: "cuivre_laiton", form: "tube", grade: "Cu-DHP" });
    expect(keywordScore("raccords de plomberie", text)).toBe(1);
    expect(keywordScore("bois de chêne", text)).toBe(0);
  });
});
