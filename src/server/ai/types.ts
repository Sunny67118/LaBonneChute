export interface ProviderInput {
  images: { base64: string; mediaType: "image/webp" | "image/jpeg" | "image/png" }[];
  context?: string;
  /** Horodatage (ms) au-delà duquel on abandonne : délai global ≈ 25 s, nouvelles tentatives comprises. */
  deadline: number;
  /** Autre tâche que la reconnaissance d'un lot (ex. lecture d'un certificat matière) : consigne et schéma JSON propres. */
  task?: { system: string; schema: object; text: string };
}

export interface ProviderCall {
  raw: unknown;
  model: string;
  inputTokens: number | null;
  outputTokens: number | null;
}

/** Erreur de fournisseur : `code` court et sans donnée sensible (journalisé tel quel). */
export class AiError extends Error {
  constructor(
    public code: string,
    public retryable: boolean,
    public switchModel = false,
  ) {
    super(code);
  }
}
