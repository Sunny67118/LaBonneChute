import { z } from "zod";
import { FORMS } from "@/lib/format";

/**
 * Sortie structurée de l'analyse photo. Chaque champ porte une valeur ET une confiance (0 à 1).
 * La sortie du modèle est traitée comme NON FIABLE : schéma strict, bornes, textes nettoyés (pas de HTML, pas de lien).
 */

export const MATIERES = ["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre", "inconnu"] as const;
export const ETATS = ["neuf_non_utilise", "chute_propre", "legerement_oxyde", "souille", "inconnu"] as const;
export const FORMES = [...FORMS, "autre", "inconnu"] as const;
export const AVERTISSEMENTS = ["melange_matieres", "souillure", "corrosion", "danger_apparent", "photo_insuffisante", "echelle_inconnue", "autre"] as const;

const conf = { type: "number", minimum: 0, maximum: 1, description: "Confiance de 0 (aucune) à 1 (certain)" } as const;
const nullableText = (description: string) => ({ type: ["string", "null"], description }) as const;
const field = (valeur: object) => ({ type: "object", properties: { valeur, confiance: conf }, required: ["valeur", "confiance"], additionalProperties: false }) as const;

/** Schéma JSON envoyé au fournisseur (sous-ensemble supporté par Gemini et Claude). */
export const ANALYSIS_JSON_SCHEMA = {
  type: "object",
  additionalProperties: false,
  properties: {
    matiere: field({ type: "string", enum: MATIERES }),
    nuance_ou_essence: field(nullableText("Nuance (S235, 304L, 6060…) ou essence (chêne, hêtre…) ; null si non déductible")),
    forme: field({ type: "string", enum: FORMES }),
    etat: field({ type: "string", enum: ETATS }),
    dimensions_estimees: field(nullableText("Dimensions visibles, ex. « longueurs 1 à 3 m, section 40×40 mm » ; null si inconnues")),
    quantite_ou_nombre_de_pieces: field(nullableText("Ex. « environ 40 barres », « 1 palette » ; null si inconnu")),
    poids_estime_kg: {
      type: "object",
      additionalProperties: false,
      properties: {
        min: { type: ["number", "null"], minimum: 0, maximum: 100000 },
        max: { type: ["number", "null"], minimum: 0, maximum: 100000 },
        methode: { type: "string", description: "Comment le poids a été estimé (volume apparent × densité, nombre de pièces × masse linéique…) ou pourquoi il ne peut pas l'être" },
        reperes: { type: "array", maxItems: 5, items: { type: "string" }, description: "Repères d'échelle visibles utilisés : palette standard 120×80, benne, porte, pièce de référence…" },
        confiance: conf,
      },
      required: ["min", "max", "methode", "reperes", "confiance"],
    },
    conditionnement: field(nullableText("Palette, rack, benne, big-bag, caisse… ; null si inconnu")),
    avertissements: {
      type: "array",
      maxItems: 6,
      items: {
        type: "object",
        additionalProperties: false,
        properties: { type: { type: "string", enum: AVERTISSEMENTS }, message: { type: "string" } },
        required: ["type", "message"],
      },
    },
    questions_a_poser: { type: "array", maxItems: 5, items: { type: "string" }, description: "Questions courtes à poser au vendeur pour lever les doutes" },
    zones: {
      type: "array",
      maxItems: 12,
      description: "Cadres normalisés (0 à 1, origine en haut à gauche) autour des pièces reconnues",
      items: {
        type: "object",
        additionalProperties: false,
        properties: {
          photo: { type: "integer", minimum: 0, maximum: 7, description: "Index de la photo (0 = première)" },
          x: { type: "number", minimum: 0, maximum: 1 },
          y: { type: "number", minimum: 0, maximum: 1 },
          w: { type: "number", minimum: 0, maximum: 1 },
          h: { type: "number", minimum: 0, maximum: 1 },
          label: { type: "string" },
        },
        required: ["photo", "x", "y", "w", "h", "label"],
      },
    },
  },
  required: ["matiere", "nuance_ou_essence", "forme", "etat", "dimensions_estimees", "quantite_ou_nombre_de_pieces", "poids_estime_kg", "conditionnement", "avertissements", "questions_a_poser", "zones"],
} as const;

/** Texte venant du modèle : sans balises, sans lien, sans caractères de contrôle, longueur bornée. */
export function cleanText(s: unknown, max = 200): string | null {
  if (typeof s !== "string") return null;
  const t = s
    .replace(/<[^>]*>/g, " ")
    .replace(/\b(?:https?|ftp|javascript|data|file):\S*/gi, " ")
    .replace(/\bwww\.\S+/gi, " ")
    .replace(/[\u0000-\u001f\u007f<>]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, max);
  return t.length ? t : null;
}

const confidence = z.number().finite().transform((n) => Math.min(1, Math.max(0, n)));
const text = (max: number) => z.union([z.string(), z.null()]).transform((s) => cleanText(s, max));
const f = <T extends z.ZodTypeAny>(v: T) => z.object({ valeur: v, confiance: confidence });
const kg = z.union([z.number().finite(), z.null()]).transform((n) => (n == null || n < 0 ? null : Math.min(100_000, Math.round(n))));

export const AnalysisSchema = z
  .object({
    matiere: f(z.enum(MATIERES)),
    nuance_ou_essence: f(text(60)),
    forme: f(z.enum(FORMES)),
    etat: f(z.enum(ETATS)),
    dimensions_estimees: f(text(160)),
    quantite_ou_nombre_de_pieces: f(text(120)),
    poids_estime_kg: z.object({
      min: kg,
      max: kg,
      methode: z.string().transform((s) => cleanText(s, 300) ?? "Non précisée"),
      reperes: z.array(z.string()).max(8).transform((a) => a.map((s) => cleanText(s, 80)).filter((s): s is string => !!s).slice(0, 5)),
      confiance: confidence,
    }),
    conditionnement: f(text(120)),
    avertissements: z
      .array(z.object({ type: z.enum(AVERTISSEMENTS).catch("autre"), message: z.string() }))
      .max(10)
      .transform((a) => a.map((w) => ({ type: w.type, message: cleanText(w.message, 200) })).filter((w): w is { type: (typeof AVERTISSEMENTS)[number]; message: string } => !!w.message).slice(0, 6)),
    questions_a_poser: z.array(z.string()).max(10).transform((a) => a.map((s) => cleanText(s, 160)).filter((s): s is string => !!s).slice(0, 5)),
    zones: z
      .array(z.object({ photo: z.number().int(), x: z.number(), y: z.number(), w: z.number(), h: z.number(), label: z.string() }))
      .max(30)
      .transform((a) =>
        a
          .filter((b) => b.photo >= 0 && b.photo < 8 && [b.x, b.y, b.w, b.h].every((n) => Number.isFinite(n) && n >= 0 && n <= 1) && b.w > 0 && b.h > 0)
          .map((b) => ({ ...b, w: Math.min(b.w, 1 - b.x), h: Math.min(b.h, 1 - b.y), label: cleanText(b.label, 40) ?? "" }))
          .slice(0, 12),
      ),
  })
  .transform((a) => {
    // min > max : on remet dans l'ordre ; un seul des deux connu : fourchette dégénérée.
    let { min, max } = a.poids_estime_kg;
    if (min != null && max != null && min > max) [min, max] = [max, min];
    if (min == null && max != null) min = max;
    if (max == null && min != null) max = min;
    return { ...a, poids_estime_kg: { ...a.poids_estime_kg, min, max, confiance: min == null ? 0 : a.poids_estime_kg.confiance } };
  });

export type Analysis = z.output<typeof AnalysisSchema>;

/** Format consommé par le parcours « Déclarer » (rétro-compatible) + détails de l'analyse. */
export interface Prediction {
  matiere: string;
  nuance_ou_essence: string | null;
  forme: string;
  etat: string;
  poids_estime_kg: { valeur: number; min: number; max: number } | { valeur: null; min: null; max: null };
  dimensions_estimees: string | null;
  confiance: number;
  avertissements: string[];
  details?: {
    champs: Record<string, number>;
    quantite: string | null;
    conditionnement: string | null;
    methode_poids: string;
    reperes: string[];
    questions: string[];
    zones: Analysis["zones"];
  };
}

export function toPrediction(a: Analysis): Prediction {
  const { min, max } = a.poids_estime_kg;
  const global = 0.4 * a.matiere.confiance + 0.2 * a.forme.confiance + 0.1 * a.etat.confiance + 0.3 * a.poids_estime_kg.confiance;
  const unknownMat = a.matiere.valeur === "inconnu";
  return {
    matiere: unknownMat ? "autre" : a.matiere.valeur,
    nuance_ou_essence: a.nuance_ou_essence.valeur,
    forme: a.forme.valeur === "inconnu" || a.forme.valeur === "autre" ? "" : a.forme.valeur,
    etat: a.etat.valeur === "inconnu" ? "chute_propre" : a.etat.valeur,
    poids_estime_kg: min != null && max != null ? { valeur: Math.round((min + max) / 2), min, max } : { valeur: null, min: null, max: null },
    dimensions_estimees: a.dimensions_estimees.valeur,
    confiance: Math.round(Math.min(1, Math.max(0, unknownMat ? Math.min(global, 0.3) : global)) * 100) / 100,
    avertissements: a.avertissements.map((w) => w.message),
    details: {
      champs: {
        matiere: a.matiere.confiance,
        nuance_ou_essence: a.nuance_ou_essence.confiance,
        forme: a.forme.confiance,
        etat: a.etat.confiance,
        dimensions_estimees: a.dimensions_estimees.confiance,
        quantite: a.quantite_ou_nombre_de_pieces.confiance,
        poids: a.poids_estime_kg.confiance,
        conditionnement: a.conditionnement.confiance,
      },
      quantite: a.quantite_ou_nombre_de_pieces.valeur,
      conditionnement: a.conditionnement.valeur,
      methode_poids: a.poids_estime_kg.methode,
      reperes: a.poids_estime_kg.reperes,
      questions: a.questions_a_poser,
      zones: a.zones,
    },
  };
}

/** Saisie manuelle assistée : aucune proposition, confiance nulle, l'utilisateur remplit. */
export function manualPrediction(reason: string): Prediction {
  return {
    matiere: "acier",
    nuance_ou_essence: null,
    forme: "",
    etat: "chute_propre",
    poids_estime_kg: { valeur: null, min: null, max: null },
    dimensions_estimees: null,
    confiance: 0,
    avertissements: [reason],
  };
}
