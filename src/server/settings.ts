import "server-only";
import { getDb, type Queryable } from "./db";
import type { FeeRates, PlanCode, PriceBounds } from "@/lib/pricing";

/** Paramètres modifiables par l'admin (table `settings`). Valeurs par défaut = celles du cahier des charges. */
export const DEFAULT_SETTINGS = {
  match_radius_km: { value: 50, description: "Rayon de mise en relation par défaut (km)" },
  buyer_fee_rate: { value: 0.06, description: "Frais de service acheteur (ajoutés au prix affiché)" },
  payment_fee_rate: { value: 0.01, description: "Frais estimés du prestataire de paiement (suivi interne)" },
  price_coef_default: { value: 0.5, description: "Coefficient de prix suggéré (part du prix du neuf)" },
  price_coef_min: { value: 0.4, description: "Coefficient minimum conseillé" },
  price_coef_max: { value: 0.6, description: "Coefficient maximum conseillé" },
  first_month_free: { value: true, description: "Premier mois gratuit sur les abonnements" },
  ai_confidence_threshold: { value: 0.6, description: "Seuil de confiance IA sous lequel on bascule en formulaire manuel" },
  auto_release_business_days: { value: 5, description: "Libération automatique des fonds après N jours ouvrés sans litige" },
  lot_expiry_days: { value: 30, description: "Expiration des annonces sans acheteur (jours)" },
  vat_rate: { value: 0.2, description: "Taux de TVA appliqué aux factures La Bonne Chute" },
  transport_factor_kgco2e_per_tkm: { value: null, description: "Facteur d'émission transport (kgCO2e / t·km) — À VALIDER (ADEME)" },
  rse_option_monthly_cents: { value: 3900, description: "Option certificat RSE complet seul (Essentiel), €/mois en centimes" },
  company_legal: {
    value: {
      name: "La Bonne Chute (projet étudiant)",
      address: "Adresse à compléter",
      siret: "SIRET à compléter",
      vat_number: "TVA intracom. à compléter",
    },
    description: "Mentions légales de l'émetteur des factures",
  },
} as const;

export type SettingKey = keyof typeof DEFAULT_SETTINGS;

export async function getSettings(q?: Queryable): Promise<Record<SettingKey, unknown>> {
  const db = q ?? (await getDb());
  const rows = await db.query<{ key: string; value: unknown }>("select key, value from settings");
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(DEFAULT_SETTINGS)) out[k] = v.value;
  for (const r of rows) out[r.key] = r.value;
  return out as Record<SettingKey, unknown>;
}

export async function getNumber(key: SettingKey, q?: Queryable): Promise<number> {
  const s = await getSettings(q);
  return Number(s[key]);
}

export interface PlanRow {
  code: PlanCode;
  label: string;
  entry_door: string;
  monthly_price_cents: string;
  setup_fee_cents: string;
  seller_commission_rate: string;
  rse_level: "simple" | "complet";
  stripe_price_id: string | null;
}

export async function getPlans(q?: Queryable): Promise<PlanRow[]> {
  const db = q ?? (await getDb());
  return db.query<PlanRow>(
    "select * from plans order by case code when 'essentiel' then 1 when 'volume' then 2 else 3 end",
  );
}

export async function getFeeRates(sellerPlan: PlanCode, q?: Queryable): Promise<FeeRates> {
  const s = await getSettings(q);
  const plans = await getPlans(q);
  const p = plans.find((x) => x.code === sellerPlan) ?? plans.find((x) => x.code === "essentiel");
  return {
    buyerFeeRate: Number(s.buyer_fee_rate),
    sellerCommissionRate: Number(p?.seller_commission_rate ?? 0.06),
    paymentFeeRate: Number(s.payment_fee_rate),
  };
}

export async function getPriceBounds(q?: Queryable): Promise<PriceBounds> {
  const s = await getSettings(q);
  return {
    defaultCoefficient: Number(s.price_coef_default),
    minCoefficient: Number(s.price_coef_min),
    maxCoefficient: Number(s.price_coef_max),
  };
}
