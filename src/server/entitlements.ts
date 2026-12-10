import "server-only";
import { getDb, type Queryable } from "./db";
import { getPlans, getSettings } from "./settings";
import { resolveEntitlements, type Entitlements, type OrgEntitlementInput, type PricingGrid } from "@/lib/entitlements";
import type { PlanCode } from "@/lib/pricing";

/** Grille tarifaire courante : taux de la table `plans` et des `settings` (modifiables par l'admin). */
export async function getPricingGrid(q?: Queryable): Promise<PricingGrid> {
  const [s, plans] = await Promise.all([getSettings(q), getPlans(q)]);
  const rate = (code: PlanCode) => {
    const p = plans.find((x) => x.code === code);
    if (!p) throw new Error(`Formule ${code} absente de la grille tarifaire`);
    return Number(p.seller_commission_rate);
  };
  return {
    buyerFeeRate: Number(s.buyer_fee_rate),
    paymentFeeRate: Number(s.payment_fee_rate),
    sellerCommissionRates: { essentiel: rate("essentiel"), volume: rate("volume"), connecte: rate("connecte") },
    forecastPlans: Array.isArray(s.forecast_plans) ? (s.forecast_plans as PlanCode[]).filter((x) => ["essentiel", "volume", "connecte"].includes(x)) : undefined,
  };
}

const ORG_COLS = "plan, subscription_status, rse_option, subscription_trial_ends_at, grace_until, pending_plan, pending_plan_effective_at, current_period_end";

/**
 * getEntitlements(organisation) — à utiliser PARTOUT (interface, API, Stripe, documents, e-mails).
 * Accepte un identifiant (relu en base, donc toujours à jour) ou une ligne d'organisation déjà chargée.
 */
export async function getEntitlements(org: string | OrgEntitlementInput, q?: Queryable, now: Date = new Date()): Promise<Entitlements> {
  const db = q ?? (await getDb());
  const row = typeof org === "string" ? await db.one<OrgEntitlementInput>(`select ${ORG_COLS} from organizations where id = $1`, [org]) : org;
  if (!row) throw new Error("Organisation introuvable");
  return resolveEntitlements(row, await getPricingGrid(db), now);
}
