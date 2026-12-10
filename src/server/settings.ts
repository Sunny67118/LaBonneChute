import "server-only";
import { getDb, type Queryable } from "./db";
import type { PlanCode, PriceBounds } from "@/lib/pricing";

/** Paramètres modifiables par l'admin (table `settings`). Valeurs par défaut = celles du cahier des charges. */
export const DEFAULT_SETTINGS = {
  match_radius_km: { value: 50, description: "Rayon de mise en relation par défaut (km)" },
  buyer_fee_rate: { value: 0.06, description: "Frais de service acheteur (ajoutés au prix affiché)" },
  payment_fee_rate: { value: 0.01, description: "Frais estimés du prestataire de paiement (suivi interne)" },
  price_coef_default: { value: 0.5, description: "Coefficient de prix suggéré (part du prix du neuf)" },
  price_coef_min: { value: 0.4, description: "Coefficient minimum conseillé" },
  price_coef_max: { value: 0.6, description: "Coefficient maximum conseillé" },
  first_month_free: { value: true, description: "Premier mois gratuit sur les abonnements" },
  grace_period_days: { value: 7, description: "Période de grâce après un défaut de paiement d'abonnement (jours)" },
  ai_confidence_threshold: { value: 0.6, description: "Seuil de confiance IA sous lequel on bascule en formulaire manuel" },
  auto_release_business_days: { value: 5, description: "Libération automatique des fonds après N jours ouvrés sans litige" },
  lot_expiry_days: { value: 30, description: "Expiration des annonces sans acheteur (jours)" },
  vat_rate: { value: 0.2, description: "Taux de TVA appliqué aux factures La Bonne Chute" },
  transport_factor_kgco2e_per_tkm: { value: null, description: "Facteur d'émission transport (kgCO2e / t·km) — À VALIDER (ADEME)" },
  rse_option_monthly_cents: { value: 3900, description: "Option certificat RSE complet seul (Essentiel), €/mois en centimes" },
  forecast_plans: { value: ["connecte"], description: "Formules ayant accès aux prévisions d'approvisionnement (liste de codes de formule) — À VALIDER" },
  connector_setup_fee_at_activation: { value: true, description: "Frais d'installation Connecté facturés à l'activation effective du connecteur (première clé API), pas à la souscription — À VALIDER" },
  feature_flow_ml: { value: true, description: "Radar d'approvisionnement : prévision ML activée (sinon statistiques seules). La variable FEATURE_FLOW_ML=off la coupe aussi." },
  ml_min_weeks: { value: 12, description: "Prévision ML : semaines d'historique minimum par flux" },
  ml_min_deposits: { value: 6, description: "Prévision ML : nombre de dépôts minimum par flux" },
  flow_min_deposits: { value: 2, description: "Prévision statistique : dépôts minimum (sinon « données insuffisantes »)" },
  capturable_share_default: { value: 0.5, description: "Part captable prudente par défaut (part de la production d'un flux qu'un acheteur obtient) — À VALIDER" },
  coverage_target_probability: { value: 0.9, description: "Probabilité de couverture visée pour les recommandations" },
  coverage_alert_threshold: { value: 0.7, description: "Alerte si la probabilité de couvrir le besoin passe sous ce seuil" },
  dependency_alert_share: { value: 0.6, description: "Alerte de dépendance si une source porte plus de cette part du besoin" },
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

export async function getPriceBounds(q?: Queryable): Promise<PriceBounds> {
  const s = await getSettings(q);
  return {
    defaultCoefficient: Number(s.price_coef_default),
    minCoefficient: Number(s.price_coef_min),
    maxCoefficient: Number(s.price_coef_max),
  };
}
