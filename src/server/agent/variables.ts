import "server-only";
import { getDb, type Queryable } from "../db";
import { getPlans, getSettings } from "../settings";
import { eur } from "@/lib/format";
import { subscriptionBreakEvenCents, type PlanCode } from "@/lib/pricing";
import { PLAN_LABELS } from "@/lib/entitlements";
import { getAgentSettings } from "./config";

/**
 * Valeurs des variables `{{…}}` de la base de connaissances, LUES À CHAQUE RÉPONSE dans la source de vérité
 * (tables `plans`, `settings`, `erp_connectors_status`, `agent_settings`). Rien n'est recopié dans les textes.
 */
const pct = (r: number) => `${(Math.round(r * 1000) / 10).toString().replace(".", ",")} %`;

export interface PricingFacts {
  plans: { code: PlanCode; label: string; monthlyCents: number; setupCents: number; commissionRate: number; entryDoor: string }[];
  buyerFeeRate: number;
  rseOptionMonthlyCents: number;
  firstMonthFree: boolean;
  breakEvenVolumeCents: number | null;
  coef: { min: number; max: number; def: number };
  radiusKm: number;
  releaseDays: number;
  expiryDays: number;
  forecastPlans: string[];
}

export async function pricingFacts(q?: Queryable): Promise<PricingFacts> {
  const db = q ?? (await getDb());
  const [s, plans] = await Promise.all([getSettings(db), getPlans(db)]);
  const P = plans.map((p) => ({
    code: p.code,
    label: p.label,
    monthlyCents: Number(p.monthly_price_cents),
    setupCents: Number(p.setup_fee_cents),
    commissionRate: Number(p.seller_commission_rate),
    entryDoor: p.entry_door,
  }));
  const ess = P.find((p) => p.code === "essentiel");
  const vol = P.find((p) => p.code === "volume");
  const be = ess && vol ? subscriptionBreakEvenCents(vol.monthlyCents, ess.commissionRate) : null;
  const fp = Array.isArray(s.forecast_plans) ? (s.forecast_plans as string[]) : ["connecte"];
  return {
    plans: P,
    buyerFeeRate: Number(s.buyer_fee_rate),
    rseOptionMonthlyCents: Number(s.rse_option_monthly_cents),
    firstMonthFree: Boolean(s.first_month_free),
    breakEvenVolumeCents: be != null && Number.isFinite(be) ? be : null,
    coef: { min: Number(s.price_coef_min), max: Number(s.price_coef_max), def: Number(s.price_coef_default) },
    radiusKm: Number(s.match_radius_km),
    releaseDays: Number(s.auto_release_business_days),
    expiryDays: Number(s.lot_expiry_days),
    forecastPlans: fp.map((c) => PLAN_LABELS[c as PlanCode] ?? c),
  };
}

export async function erpStatuses(q?: Queryable): Promise<Record<string, string>> {
  const db = q ?? (await getDb());
  const LABELS: Record<string, string> = { en_preparation: "en préparation", pilote: "en pilote", disponible: "disponible" };
  const rows = await db.query<{ code: string; status: string }>("select code, status from erp_connectors_status").catch(() => []);
  const out: Record<string, string> = { sap: "en préparation", divalto: "en préparation" };
  for (const r of rows) out[r.code] = LABELS[r.status] ?? "en préparation";
  return out;
}

export async function resolveVariables(q?: Queryable): Promise<Record<string, string>> {
  const db = q ?? (await getDb());
  const [f, erp, agent] = await Promise.all([pricingFacts(db), erpStatuses(db), getAgentSettings(db)]);
  const v: Record<string, string> = {
    "frais.acheteur": pct(f.buyerFeeRate),
    "option.rse.mensuel": eur(f.rseOptionMonthlyCents, { decimals: false }),
    "seuil.volume": f.breakEvenVolumeCents != null ? `${eur(f.breakEvenVolumeCents, { decimals: false })}` : "(non applicable)",
    "prix.coef.min": pct(f.coef.min),
    "prix.coef.max": pct(f.coef.max),
    "prix.coef.defaut": pct(f.coef.def),
    "rayon.km": String(f.radiusKm),
    "liberation.jours": String(f.releaseDays),
    "annonce.expiration.jours": String(f.expiryDays),
    "previsions.formules": f.forecastPlans.join(", "),
    "agent.retention.jours": String(agent.retention_days),
    "premier_mois_offert": f.firstMonthFree ? "oui" : "non",
  };
  for (const p of f.plans) {
    v[`tarif.${p.code}.mensuel`] = eur(p.monthlyCents, { decimals: false });
    v[`tarif.${p.code}.installation`] = eur(p.setupCents, { decimals: false });
    v[`commission.${p.code}`] = pct(p.commissionRate);
  }
  for (const [code, label] of Object.entries(erp)) v[`erp.${code}`] = label;
  return v;
}

export { pct };
