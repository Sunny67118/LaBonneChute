/**
 * Moteur de prix et de commissions — fonctions pures, sans accès base.
 * Toutes les valeurs (taux, bornes) sont passées en paramètre : elles viennent de la table `settings`
 * et de la table `plans`, jamais codées en dur dans la logique.
 * Montants en centimes (entiers).
 */

export type PlanCode = "essentiel" | "volume" | "connecte";

export interface FeeRates {
  /** Frais de service acheteur (ex. 0.06) */
  buyerFeeRate: number;
  /** Commission vendeur selon la formule (ex. 0.06 Essentiel, 0 abonné) */
  sellerCommissionRate: number;
  /** Frais estimés du prestataire de paiement (ex. 0.01) — suivi interne uniquement */
  paymentFeeRate?: number;
}

export interface FeeBreakdown {
  lotPriceCents: number;
  buyerFeeCents: number;
  buyerTotalCents: number;
  sellerCommissionCents: number;
  sellerNetCents: number;
  platformRevenueCents: number;
  paymentFeeCents: number;
  deliveryCostCents: number;
}

const round = (n: number) => Math.round(n);

export function computeFees(lotPriceCents: number, rates: FeeRates, deliveryCostCents = 0): FeeBreakdown {
  if (!Number.isInteger(lotPriceCents) || lotPriceCents < 0) throw new Error("Montant invalide");
  const buyerFeeCents = round(lotPriceCents * rates.buyerFeeRate);
  const sellerCommissionCents = round(lotPriceCents * rates.sellerCommissionRate);
  const buyerTotalCents = lotPriceCents + buyerFeeCents + deliveryCostCents; // livraison : au prix transporteur, sans marge
  return {
    lotPriceCents,
    buyerFeeCents,
    buyerTotalCents,
    sellerCommissionCents,
    sellerNetCents: lotPriceCents - sellerCommissionCents,
    platformRevenueCents: buyerFeeCents + sellerCommissionCents,
    paymentFeeCents: round(buyerTotalCents * (rates.paymentFeeRate ?? 0)),
    deliveryCostCents,
  };
}

/** Seuil de ventes mensuelles à partir duquel l'abonnement est plus rentable que la commission. */
export function subscriptionBreakEvenCents(monthlyPriceCents: number, commissionRate: number): number {
  if (commissionRate <= 0) return Infinity;
  return round(monthlyPriceCents / commissionRate);
}

export interface PriceBounds {
  defaultCoefficient: number; // 0.5
  minCoefficient: number; // 0.4
  maxCoefficient: number; // 0.6
}

export interface ReferencePrice {
  newPriceMinEurT: number | null;
  newPriceMaxEurT: number | null;
  recyclerPriceMinEurT: number | null;
  recyclerPriceMaxEurT: number | null;
  warning?: string | null;
}

export function midpoint(min: number | null, max: number | null): number | null {
  if (min == null && max == null) return null;
  if (min == null) return max;
  if (max == null) return min;
  return (min + max) / 2;
}

/** Prix suggéré (centimes / tonne) = prix du neuf (milieu de fourchette) × coefficient borné. */
export function suggestPricePerTonneCents(ref: ReferencePrice, bounds: PriceBounds, coefficient = bounds.defaultCoefficient): number | null {
  const mid = midpoint(ref.newPriceMinEurT, ref.newPriceMaxEurT);
  if (mid == null) return null;
  const c = clamp(coefficient, bounds.minCoefficient, bounds.maxCoefficient);
  return round(mid * c * 100);
}

export function clamp(n: number, min: number, max: number) {
  return Math.min(max, Math.max(min, n));
}

/** Vérifie si un prix demandé sort de la fourchette 40–60 % (avertissement, jamais blocage). */
export function priceWarning(pricePerTonneCents: number, ref: ReferencePrice, bounds: PriceBounds): string | null {
  const mid = midpoint(ref.newPriceMinEurT, ref.newPriceMaxEurT);
  if (mid == null || mid === 0) return null;
  const ratio = pricePerTonneCents / 100 / mid;
  if (ratio < bounds.minCoefficient)
    return `Prix inférieur à ${Math.round(bounds.minCoefficient * 100)} % du neuf : vous pourriez vendre plus cher.`;
  if (ratio > bounds.maxCoefficient)
    return `Prix supérieur à ${Math.round(bounds.maxCoefficient * 100)} % du neuf : le lot risque de ne pas trouver preneur.`;
  return null;
}

export function lotTotalCents(weightKg: number, pricePerTonneCents: number): number {
  return round((weightKg / 1000) * pricePerTonneCents);
}

export interface Range {
  min: number;
  max: number;
}

export interface Comparison {
  recyclerCents: Range;
  saleCents: Range;
  commissionCents: Range;
  netCents: Range;
  gainCents: Range;
}

/**
 * Comparaison « Au ferrailleur / Avec La Bonne Chute / Gain ».
 * Prix recycleur négatif = coût d'évacuation payé par l'usine (bois, plastique).
 */
export function compareWithRecycler(
  tonnes: number,
  recyclerEurT: Range,
  saleEurT: Range,
  sellerCommissionRate: number,
): Comparison {
  const c = (eur: number) => round(eur * 100);
  const recycler = { min: c(tonnes * recyclerEurT.min), max: c(tonnes * recyclerEurT.max) };
  const sale = { min: c(tonnes * saleEurT.min), max: c(tonnes * saleEurT.max) };
  const commission = { min: round(sale.min * sellerCommissionRate), max: round(sale.max * sellerCommissionRate) };
  const net = { min: sale.min - commission.min, max: sale.max - commission.max };
  return {
    recyclerCents: recycler,
    saleCents: sale,
    commissionCents: commission,
    netCents: net,
    gainCents: { min: net.min - recycler.min, max: net.max - recycler.max },
  };
}
