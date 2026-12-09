/**
 * Réactions emoji : liste blanche fermée. Toute autre valeur est refusée côté serveur
 * (jamais de texte libre ni de HTML). Les emoji ne servent qu'au contenu des réactions.
 */
export const QUICK_REACTIONS = ["👍", "✅", "🙏", "👀", "❤️", "😂"] as const;

export const REACTION_GROUPS: { label: string; emojis: string[] }[] = [
  { label: "Fréquents", emojis: [...QUICK_REACTIONS] },
  { label: "Accord", emojis: ["👌", "🤝", "👏", "🙌", "💪", "🎉", "🔥", "⭐", "💯", "🆗"] },
  { label: "Émotions", emojis: ["😀", "😊", "😉", "🙂", "😅", "🤔", "😮", "😕", "😢", "😬"] },
  { label: "Travail", emojis: ["📦", "🚚", "🏗️", "🔧", "🔩", "📐", "📏", "🧱", "♻️", "🌱"] },
  { label: "Suivi", emojis: ["⏳", "📅", "📍", "📷", "📝", "💶", "❓", "❗", "⚠️", "❌"] },
];

export const ALLOWED_REACTIONS: ReadonlySet<string> = new Set(REACTION_GROUPS.flatMap((g) => g.emojis));

export const isAllowedReaction = (v: unknown): v is string =>
  typeof v === "string" && v.length > 0 && v.length <= 16 && ALLOWED_REACTIONS.has(v);

export interface ReactionSummary {
  emoji: string;
  count: number;
  mine: boolean;
  who: string[];
}
