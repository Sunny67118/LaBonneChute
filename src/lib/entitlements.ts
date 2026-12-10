/**
 * Droits par formule — SOURCE UNIQUE DE VÉRITÉ (fonctions pures, sans accès base).
 *
 *   resolveEntitlements(org, grid, now) → droits + taux applicables à l'organisation, à l'instant `now`
 *
 * Côté serveur, toujours passer par `getEntitlements()` (src/server/entitlements.ts), qui charge la
 * grille tarifaire (tables `plans` et `settings`) : aucun taux ni droit n'est codé en dur ailleurs.
 * Les montants se calculent ensuite avec `computeFees(montant, droits)` (src/lib/pricing.ts).
 */
import type { PlanCode } from "./pricing";

export type Feature =
  | "entry_photo"
  | "entry_excel"
  | "entry_api"
  | "webhooks"
  | "rse_simple"
  | "rse_complete"
  | "zero_seller_commission"
  | "forecast";

const MATRIX: Record<PlanCode, Feature[]> = {
  essentiel: ["entry_photo", "rse_simple"],
  volume: ["entry_photo", "entry_excel", "rse_simple", "rse_complete", "zero_seller_commission"],
  connecte: ["entry_photo", "entry_excel", "entry_api", "webhooks", "rse_simple", "rse_complete", "zero_seller_commission", "forecast"],
};

/**
 * Prévisions d'approvisionnement (complément n° 4, N1) : les formules qui y ont droit sont une DONNÉE de la grille
 * tarifaire (`settings.forecast_plans`, modifiable par l'admin) ; à défaut, la matrice ci-dessus (Connecté).
 */
const forecastPlansOf = (grid?: Pick<PricingGrid, "forecastPlans"> | null): PlanCode[] =>
  grid?.forecastPlans ?? (Object.keys(MATRIX) as PlanCode[]).filter((p) => MATRIX[p].includes("forecast"));

function featuresOf(plan: PlanCode, grid?: Pick<PricingGrid, "forecastPlans"> | null): Feature[] {
  const base = MATRIX[plan].filter((f) => f !== "forecast");
  return forecastPlansOf(grid).includes(plan) ? [...base, "forecast"] : base;
}

export const PLAN_RANK: Record<PlanCode, number> = { essentiel: 0, volume: 1, connecte: 2 };
export const PLAN_LABELS: Record<PlanCode, string> = { essentiel: "Essentiel", volume: "Volume", connecte: "Connecté" };

type DateLike = string | Date | null | undefined;
const time = (d: DateLike) => (d == null ? null : new Date(d).getTime());

export interface OrgEntitlementInput {
  plan: PlanCode;
  subscription_status?: string | null;
  rse_option?: boolean | null;
  subscription_trial_ends_at?: DateLike;
  grace_until?: DateLike;
  pending_plan?: PlanCode | null;
  pending_plan_effective_at?: DateLike;
  current_period_end?: DateLike;
}

/** Grille tarifaire (table `plans` + `settings`). */
export interface PricingGrid {
  buyerFeeRate: number;
  paymentFeeRate: number;
  sellerCommissionRates: Record<PlanCode, number>;
  /** Formules ayant accès aux prévisions (réglage `forecast_plans`) */
  forecastPlans?: PlanCode[];
}

export interface Entitlements {
  /** Formule dont les droits s'appliquent maintenant */
  plan: PlanCode;
  /** Formule souscrite (peut différer : essai expiré, impayé après grâce, descente arrivée à échéance) */
  subscribedPlan: PlanCode;
  status: string;
  canPhoto: boolean;
  canExcelImport: boolean;
  canApiErp: boolean;
  canUseWebhooks: boolean;
  /** Prévisions d'approvisionnement, outil « Mon besoin » complet, alertes prédictives (Connecté) */
  canForecast: boolean;
  /** Horizon de prévision accessible (0 = aucune prévision) */
  forecastHorizonWeeks: number;
  rseLevel: "simple" | "complet";
  /** Commission vendeur (ex. 0.06 Essentiel, 0 Volume/Connecté) */
  sellerCommissionRate: number;
  /** Frais de service acheteur : identique quelle que soit la formule du vendeur */
  buyerFeeRate: number;
  /** Frais estimés du prestataire de paiement : suivi interne (admin) uniquement */
  paymentFeeRate: number;
  inTrial: boolean;
  trialEndsAt: string | null;
  inGrace: boolean;
  graceUntil: string | null;
  pendingPlan: PlanCode | null;
  pendingPlanEffectiveAt: string | null;
}

/**
 * Formule effective à l'instant `now` :
 * - une descente programmée s'applique d'elle-même à sa date d'effet ;
 * - un essai non converti, un abonnement annulé ou un impayé après la période de grâce → Essentiel.
 */
export function effectivePlan(org: OrgEntitlementInput, now: Date = new Date()): PlanCode {
  const t = now.getTime();
  const pendingDue = org.pending_plan && (time(org.pending_plan_effective_at) ?? Infinity) <= t;
  const base: PlanCode = pendingDue ? org.pending_plan! : org.plan;
  if (base === "essentiel") return "essentiel";
  switch (org.subscription_status) {
    case "active":
      return base;
    case "trialing": {
      const end = time(org.subscription_trial_ends_at);
      return end == null || end > t ? base : "essentiel";
    }
    case "past_due": {
      const grace = time(org.grace_until);
      return grace != null && grace > t ? base : "essentiel";
    }
    default:
      return "essentiel";
  }
}

export function resolveEntitlements(org: OrgEntitlementInput, grid: PricingGrid, now: Date = new Date()): Entitlements {
  const plan = effectivePlan(org, now);
  const f = featuresOf(plan, grid);
  const t = now.getTime();
  const iso = (d: DateLike) => (d == null ? null : new Date(d).toISOString());
  const pendingActive = org.pending_plan && (time(org.pending_plan_effective_at) ?? Infinity) > t;
  return {
    plan,
    subscribedPlan: org.plan,
    status: org.subscription_status ?? "none",
    canPhoto: f.includes("entry_photo"),
    canExcelImport: f.includes("entry_excel"),
    canApiErp: f.includes("entry_api"),
    canUseWebhooks: f.includes("webhooks"),
    canForecast: f.includes("forecast"),
    forecastHorizonWeeks: f.includes("forecast") ? 12 : 0,
    rseLevel: f.includes("rse_complete") || org.rse_option ? "complet" : "simple",
    sellerCommissionRate: grid.sellerCommissionRates[plan] ?? grid.sellerCommissionRates.essentiel,
    buyerFeeRate: grid.buyerFeeRate,
    paymentFeeRate: grid.paymentFeeRate,
    inTrial: org.subscription_status === "trialing" && plan !== "essentiel",
    trialEndsAt: org.subscription_status === "trialing" ? iso(org.subscription_trial_ends_at) : null,
    inGrace: org.subscription_status === "past_due" && plan !== "essentiel",
    graceUntil: org.subscription_status === "past_due" ? iso(org.grace_until) : null,
    pendingPlan: pendingActive ? org.pending_plan! : null,
    pendingPlanEffectiveAt: pendingActive ? iso(org.pending_plan_effective_at) : null,
  };
}

/** Raccourcis pour les droits fonctionnels (sans taux). */
export function hasFeature(org: OrgEntitlementInput, f: Feature, now: Date = new Date()): boolean {
  if (f === "rse_complete" && org.rse_option) return true;
  return MATRIX[effectivePlan(org, now)].includes(f);
}

export function rseLevel(org: OrgEntitlementInput, now: Date = new Date()): "simple" | "complet" {
  return hasFeature(org, "rse_complete", now) ? "complet" : "simple";
}

/** Droits perdus en passant de `from` à `to` (affichés AVANT de confirmer une descente). */
export function lostFeatures(from: PlanCode, to: PlanCode, grid?: Pick<PricingGrid, "forecastPlans"> | null): Feature[] {
  const to_ = featuresOf(to, grid);
  return featuresOf(from, grid).filter((f) => !to_.includes(f));
}

export function planFeatures(plan: PlanCode, grid?: Pick<PricingGrid, "forecastPlans"> | null): Feature[] {
  return featuresOf(plan, grid);
}

export const PLAN_FEATURE_LABELS: Record<Feature, string> = {
  entry_photo: "Déclaration par photo / QR code",
  entry_excel: "Import Excel / CSV",
  entry_api: "API / connecteur ERP-MES",
  webhooks: "Webhooks sortants signés",
  rse_simple: "Certificat RSE simple (tonnes réutilisées)",
  rse_complete: "Certificat RSE complet (tonnes, CO2, rapport appels d'offres)",
  zero_seller_commission: "Commission vendeur 0 %",
  forecast: "Prévisions d'approvisionnement et suivi des sources (IA)",
};
