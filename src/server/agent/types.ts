/** Types partagés entre le moteur de Chuti, l'API et le panneau (aucun import serveur). */
export interface PageContext {
  /** Chemin de la page (sans paramètres de requête). */
  path?: string;
  mode?: "sell" | "buy" | null;
  /** Étape de « Déclarer » ou d'un assistant. */
  step?: string | null;
  lotId?: string | null;
  needId?: string | null;
  flowId?: string | null;
  /** Filtres actifs (clés et valeurs courtes uniquement). */
  filters?: Record<string, string>;
  /** Question posée depuis un bouton « Demander à Chuti » (champ, verdict, statut, erreur d'import). */
  topic?: string | null;
}

export type Card =
  | { type: "lot"; reference: string; title: string; status: string; link: string }
  | { type: "simulation"; title: string; before?: { label: string; value: string }; after?: { label: string; value: string }; delta?: string; hypotheses: string[] }
  | { type: "plan"; label: string; features: string[] }
  | { type: "plans"; plans: { label: string; monthly: string; commission: string }[]; buyerFee: string }
  | { type: "action"; id: string; token: string; action: string; summary: string; expiresAt: string; paramsHash: string }
  | { type: "passages"; items: { title: string; text: string; link: string | null }[] };

export type UiEffect = { type: "navigate"; path: string; label: string } | { type: "highlight"; anchor: string };

/** Événements du flux de réponse (SSE) envoyés au panneau. */
export type AgentEvent =
  | { type: "meta"; conversationId: string | null; mode: "llm" | "faq" | "guard"; notice?: string }
  | { type: "state"; state: "thinking" | "answering" | "happy" | "sorry" | "alert" | "offline" }
  | { type: "text"; delta: string }
  /** Efface le texte déjà affiché (réponse remplacée après contrôle) */
  | { type: "reset" }
  | { type: "notice"; text: string }
  | { type: "card"; card: Card }
  | { type: "effect"; effect: UiEffect }
  | { type: "sources"; items: { title: string; link: string }[] }
  | { type: "done"; messageId: string | null }
  | { type: "error"; message: string };
