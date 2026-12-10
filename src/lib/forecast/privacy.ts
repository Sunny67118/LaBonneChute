/**
 * Vue acheteur d'un flux (chantier L5) : seulement des agrégats autorisés. Jamais l'historique brut ni les volumes
 * exacts — les volumes de rebuts révèlent la production d'une usine. Le vendeur choisit : standard, minimal, masqué.
 */
import { CATEGORY_LABELS, PROFILE_LABELS, type Category, type Profile } from "./stats";

export type Visibility = "standard" | "minimal" | "masque";
export const VISIBILITY_LABELS: Record<Visibility, string> = {
  standard: "Détail standard (catégorie, fourchette de volume arrondie, prochain dépôt)",
  minimal: "Minimal (catégorie seule)",
  masque: "Masqué (« Non communiqué »)",
};

/** En dessous de ce nombre de dépôts, aucune fourchette de volume (risque de reconstitution). */
export const MIN_DEPOSITS_FOR_VOLUME = 4;
/** En dessous de ce nombre de ventes, le taux de conformité n'est pas affiché. */
export const MIN_TX_FOR_CONFORMITY = 5;

const BUCKETS: [number, string][] = [
  [500, "moins de 500 kg"],
  [1000, "0,5 à 1 t"],
  [3000, "1 à 3 t"],
  [10000, "3 à 10 t"],
  [30000, "10 à 30 t"],
  [Infinity, "plus de 30 t"],
];
export const volumeBucket = (kgPerMonth: number) => BUCKETS.find(([max]) => kgPerMonth < max)![1] + " / mois";

export interface FlowFacts {
  visibility: Visibility;
  category: Category | null;
  profile: Profile | null;
  nDeposits: number;
  monthlyP50Kg: number | null;
  nextDeposit: { from: string; to: string } | null;
  trendPerWeek: number | null;
  specStability: number | null;
  conformity: number | null;
  nTransactions: number;
  insufficient: boolean;
  level: "stats" | "ml" | "insuffisant";
}

export interface BuyerFlowView {
  hidden: boolean;
  category: string;
  profile?: string;
  volume?: string;
  nextWindow?: string;
  trend?: string;
  specStability?: string;
  conformity?: string;
  transactions?: string;
  level?: string;
  notes: string[];
}

const fmtDay = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("fr-FR", { day: "numeric", month: "long", timeZone: "UTC" });

export function buyerFlowView(f: FlowFacts): BuyerFlowView {
  if (f.visibility === "masque") return { hidden: true, category: "Non communiqué", notes: ["Le vendeur a choisi de ne pas communiquer la régularité de cette source."] };
  const category = f.category ? CATEGORY_LABELS[f.category] : CATEGORY_LABELS.insuffisant;
  if (f.visibility === "minimal") return { hidden: false, category, notes: ["Le vendeur ne communique que la catégorie de régularité."] };
  const notes: string[] = ["Prévisions informatives, sans engagement du vendeur.", "La plateforme ne voit que les dépôts faits chez nous."];
  const v: BuyerFlowView = { hidden: false, category, notes };
  if (f.profile && f.profile !== "inconnu") v.profile = PROFILE_LABELS[f.profile];
  if (!f.insufficient && f.nDeposits >= MIN_DEPOSITS_FOR_VOLUME && f.monthlyP50Kg != null) v.volume = volumeBucket(f.monthlyP50Kg);
  else notes.push("Pas encore assez de dépôts pour donner une fourchette de volume.");
  if (!f.insufficient && f.nextDeposit) v.nextWindow = `entre le ${fmtDay(f.nextDeposit.from)} et le ${fmtDay(f.nextDeposit.to)}`;
  if (f.trendPerWeek != null && f.nDeposits >= MIN_DEPOSITS_FOR_VOLUME) v.trend = f.trendPerWeek > 0.01 ? "En hausse" : f.trendPerWeek < -0.01 ? "En baisse" : "Stable";
  if (f.specStability != null) v.specStability = f.specStability >= 0.9 ? "Spécification stable" : "Spécification variable";
  if (f.conformity != null && f.nTransactions >= MIN_TX_FOR_CONFORMITY) v.conformity = `${Math.round(f.conformity * 10) * 10} % de ventes sans litige`;
  v.transactions = f.nTransactions >= MIN_TX_FOR_CONFORMITY ? `${f.nTransactions} ventes` : f.nTransactions > 0 ? "moins de 5 ventes" : "aucune vente encore";
  v.level = f.level === "ml" ? "Prévision ML" : f.level === "stats" ? "Prévision statistique" : "Données insuffisantes";
  return v;
}
