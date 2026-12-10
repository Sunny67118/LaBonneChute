export interface ChutiPublicConfig {
  enabled: boolean;
  simplified: boolean;
  name: string;
  welcome: string;
  bubble: string;
  suggestions: string[];
  loggedIn: boolean;
  tips: boolean;
  voice: boolean;
  photo: boolean;
  retentionDays: number;
}

/** Question envoyée par un bouton « Demander à Chuti » : le contexte joint est visible par l'utilisateur. */
export interface ChutiAsk {
  question: string;
  /** Libellé lisible de ce qui est joint (ex. « Champ : Nuance », « Verdict d'approvisionnement »). */
  topic?: string;
  /** Étape ou identifiants supplémentaires (non sensibles). */
  step?: string;
  nonce?: number;
}
