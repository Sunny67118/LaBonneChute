import { fmtQty } from "./coverage";

/** Verdict d'approvisionnement : logique pure (sans React), partagée par l'interface et l'assistant Chuti. */
export type VerdictLevel = "ok" | "watch" | "risk" | "unknown";

/** Niveau du feu : vert au-dessus de la cible, orange jusqu'à 0,7 × … voir verdictLevel. */
export function verdictLevel(probability: number | null | undefined, target: number, hasSources: boolean): VerdictLevel {
  if (!hasSources || probability == null) return "unknown";
  if (probability >= target) return "ok";
  if (probability >= 0.5) return "watch";
  return "risk";
}

const chances = (p: number) => {
  const n = Math.round(p * 10);
  return n >= 10 ? "plus de 9 chances sur 10" : n <= 0 ? "moins de 1 chance sur 10" : `environ ${n} chance${n > 1 ? "s" : ""} sur 10`;
};

/** Phrase unique du verdict (lisible en 5 secondes). */
export function verdictSentence(level: VerdictLevel, p: { probability?: number; qtyKg: number; periodWeeks: number; horizon: number; shortfallKg?: number }) {
  const need = `${fmtQty(p.qtyKg)} toutes les ${p.periodWeeks} semaine${p.periodWeeks > 1 ? "s" : ""}`;
  switch (level) {
    case "ok":
      return `Vous êtes couvert : ${chances(p.probability!)} de recevoir vos ${need} sur les ${p.horizon} prochaines semaines.`;
    case "watch":
      return `À surveiller : ${chances(p.probability!)} de couvrir vos ${need}${p.shortfallKg ? ` ; il pourrait manquer ${fmtQty(p.shortfallKg)}` : ""}.`;
    case "risk":
      return `Risque de manque : ${chances(p.probability!)} seulement de couvrir vos ${need}${p.shortfallKg ? ` ; prévoyez environ ${fmtQty(p.shortfallKg)} d'une autre provenance` : ""}.`;
    default:
      return "Pas encore de verdict : choisissez au moins une source régulière pour estimer votre couverture.";
  }
}
