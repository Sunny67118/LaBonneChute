import "server-only";
import { z } from "zod";
import { log } from "./log";

/**
 * Reconnaissance photo des chutes (API Claude, vision), sortie JSON stricte validée par Zod.
 * Sans ANTHROPIC_API_KEY : mode dégradé → proposition par défaut (confiance 0) que l'usine corrige.
 */

export const PredictionSchema = z.object({
  matiere: z.enum(["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre"]),
  nuance_ou_essence: z.string().nullable(),
  forme: z.string(),
  etat: z.enum(["neuf_non_utilise", "chute_propre", "legerement_oxyde", "souille"]),
  poids_estime_kg: z.object({ valeur: z.number(), min: z.number(), max: z.number() }),
  dimensions_estimees: z.string().nullable(),
  confiance: z.number(),
  avertissements: z.array(z.string()),
});
export type Prediction = z.infer<typeof PredictionSchema>;

export interface PredictionResult {
  prediction: Prediction;
  provider: "claude" | "degrade";
  model?: string;
  error?: string;
}

const SYSTEM = `Tu aides des ateliers industriels à décrire leurs chutes de production (métal, bois, plastique, surstocks) à partir de photos prises au smartphone (benne, rack, palette).
Identifie la matière dominante, la nuance ou l'essence si elle est visible ou déductible (sinon null), la forme (profilé, tôle, barre, plaque, tube, copeaux, palette, rouleau, panneau, granulés, vrac, surstock), l'état, et estime le poids total en kg avec une fourchette min/max réaliste, en t'appuyant sur les dimensions visibles et les densités usuelles.
Donne une confiance entre 0 et 1. Sois prudent : en cas de doute, baisse la confiance plutôt que d'inventer.
Ajoute des avertissements courts en français si pertinent (ex. « mélange de matières », « matière souillée », « échelle difficile à estimer »).
L'usine vérifiera et corrigera ta proposition, et la pesée fera foi.`;

export function degradedPrediction(context?: string): Prediction {
  return {
    matiere: "acier",
    nuance_ou_essence: null,
    forme: "profilé",
    etat: "chute_propre",
    poids_estime_kg: { valeur: 500, min: 300, max: 800 },
    dimensions_estimees: null,
    confiance: 0,
    avertissements: [
      "Reconnaissance automatique indisponible (mode dégradé) : vérifiez et complétez chaque champ.",
      ...(context ? [`Contexte saisi : ${context.slice(0, 200)}`] : []),
    ],
  };
}

export async function recognizePhotos(
  images: { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }[],
  context?: string,
): Promise<PredictionResult> {
  if (!process.env.ANTHROPIC_API_KEY || images.length === 0) {
    return { prediction: degradedPrediction(context), provider: "degrade" };
  }
  const model = process.env.ANTHROPIC_MODEL ?? "claude-opus-5-5";
  try {
    const { default: Anthropic } = await import("@anthropic-ai/sdk");
    const { zodOutputFormat } = await import("@anthropic-ai/sdk/helpers/zod");
    const client = new Anthropic();
    const response = await client.messages.parse({
      model,
      max_tokens: 16000,
      system: SYSTEM,
      output_config: { format: zodOutputFormat(PredictionSchema), effort: "medium" },
      messages: [
        {
          role: "user",
          content: [
            ...images.slice(0, 5).map((img) => ({
              type: "image" as const,
              source: { type: "base64" as const, media_type: img.mediaType, data: img.base64 },
            })),
            { type: "text" as const, text: context ? `Contexte donné par l'atelier : ${context}` : "Décris ce lot de chutes." },
          ],
        },
      ],
    });
    if (response.stop_reason === "refusal" || !response.parsed_output) {
      return { prediction: degradedPrediction(context), provider: "degrade", model, error: `Réponse inexploitable (${response.stop_reason})` };
    }
    const p = PredictionSchema.parse(response.parsed_output);
    p.confiance = Math.min(1, Math.max(0, p.confiance));
    return { prediction: p, provider: "claude", model };
  } catch (e) {
    log.error("ai.recognition_failed", { error: String(e) });
    return { prediction: degradedPrediction(context), provider: "degrade", model, error: "Service de reconnaissance indisponible" };
  }
}
