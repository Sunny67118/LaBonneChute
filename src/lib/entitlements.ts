/**
 * Droits par formule (feature flags / entitlements) — module UNIQUE à consulter.
 * Les prix et commissions ne sont pas ici : ils sont dans la table `plans` (modifiable par l'admin).
 */
import type { PlanCode } from "./pricing";

export type Feature =
  | "entry_photo"
  | "entry_excel"
  | "entry_api"
  | "webhooks"
  | "rse_simple"
  | "rse_complete"
  | "zero_seller_commission";

const MATRIX: Record<PlanCode, Feature[]> = {
  essentiel: ["entry_photo", "rse_simple"],
  volume: ["entry_photo", "entry_excel", "rse_simple", "rse_complete", "zero_seller_commission"],
  connecte: ["entry_photo", "entry_excel", "entry_api", "webhooks", "rse_simple", "rse_complete", "zero_seller_commission"],
};

export interface OrgEntitlementInput {
  plan: PlanCode;
  subscription_status?: string | null;
  rse_option?: boolean | null;
}

/** Une formule payante n'ouvre ses droits que si l'abonnement est actif ou en essai. */
export function effectivePlan(org: OrgEntitlementInput): PlanCode {
  if (org.plan === "essentiel") return "essentiel";
  return org.subscription_status === "active" || org.subscription_status === "trialing" ? org.plan : "essentiel";
}

export function hasFeature(org: OrgEntitlementInput, f: Feature): boolean {
  const plan = effectivePlan(org);
  if (f === "rse_complete" && org.rse_option) return true;
  return MATRIX[plan].includes(f);
}

export function rseLevel(org: OrgEntitlementInput): "simple" | "complet" {
  return hasFeature(org, "rse_complete") ? "complet" : "simple";
}

export const PLAN_FEATURE_LABELS: Record<Feature, string> = {
  entry_photo: "Déclaration par photo / QR code",
  entry_excel: "Import Excel / CSV",
  entry_api: "API / connecteur ERP-MES",
  webhooks: "Webhooks sortants signés",
  rse_simple: "Certificat RSE simple (tonnes réutilisées)",
  rse_complete: "Certificat RSE complet (tonnes, CO2, rapport appels d'offres)",
  zero_seller_commission: "Commission vendeur 0 %",
};
