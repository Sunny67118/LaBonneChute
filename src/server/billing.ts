import "server-only";
import { getDb } from "./db";
import { getStripe, appUrl } from "./stripe";
import { getPlans, getSettings } from "./settings";
import { audit, notify } from "./notify";
import type { Org } from "./auth";
import type { PlanCode } from "@/lib/pricing";

/**
 * Abonnements (Stripe Billing) et onboarding vendeur (Stripe Connect Express).
 * Sans Stripe : simulation explicite (statut « essai » / « actif » posé directement, étiqueté « simulé »).
 */

export async function changePlan(org: Org, plan: PlanCode, userId: string): Promise<{ url?: string; simulated: boolean }> {
  const db = await getDb();
  const stripe = await getStripe();
  const settings = await getSettings();
  const plans = await getPlans();
  const p = plans.find((x) => x.code === plan);
  if (!p) throw new Error("Formule inconnue");

  if (plan === "essentiel") {
    if (stripe && org.stripe_subscription_id) await stripe.subscriptions.cancel(org.stripe_subscription_id);
    await db.query("update organizations set plan = 'essentiel', subscription_status = 'none', stripe_subscription_id = null, updated_at = now() where id = $1", [org.id]);
    await audit("subscription.change", { userId, orgId: org.id, details: { plan } });
    return { simulated: !stripe };
  }

  if (!stripe) {
    const trial = Boolean(settings.first_month_free);
    await db.query(
      `update organizations set plan = $2, subscription_status = $3, subscription_trial_ends_at = $4,
       connector_setup_paid = connector_setup_paid or $5, updated_at = now() where id = $1`,
      [org.id, plan, trial ? "trialing" : "active", trial ? new Date(Date.now() + 30 * 86400_000) : null, plan === "connecte"],
    );
    await audit("subscription.change", { userId, orgId: org.id, details: { plan, simulated: true } });
    await notify(org.id, { kind: "subscription", title: `Formule ${p.label} activée (simulation)`, body: trial ? "Premier mois offert." : undefined, link: "/app/abonnement" });
    return { simulated: true };
  }

  if (!p.stripe_price_id) throw new Error("Prix Stripe non configuré pour cette formule (admin → Grille tarifaire).");
  let customer = org.stripe_customer_id;
  if (!customer) {
    const c = await stripe.customers.create({ name: org.name, email: org.email ?? undefined, metadata: { organization_id: org.id } });
    customer = c.id;
    await db.query("update organizations set stripe_customer_id = $2 where id = $1", [org.id, customer]);
  }
  const lineItems: { price?: string; quantity: number; price_data?: { currency: string; unit_amount: number; product_data: { name: string } } }[] = [{ price: p.stripe_price_id, quantity: 1 }];
  // Frais d'installation Connecté : prix ponctuel ajouté à la première facture.
  if (plan === "connecte" && !org.connector_setup_paid && Number(p.setup_fee_cents) > 0)
    lineItems.push({ quantity: 1, price_data: { currency: "eur", unit_amount: Number(p.setup_fee_cents), product_data: { name: "Frais d'installation du connecteur ERP/MES (une fois)" } } });
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    locale: "fr",
    line_items: lineItems,
    subscription_data: {
      ...(settings.first_month_free ? { trial_period_days: 30 } : {}),
      metadata: { organization_id: org.id, plan },
    },
    metadata: { kind: "subscription", organization_id: org.id, plan },
    success_url: `${appUrl()}/abonnement?ok=1`,
    cancel_url: `${appUrl()}/abonnement`,
  });
  return { url: session.url!, simulated: false };
}

export async function setRseOption(org: Org, enabled: boolean, userId: string) {
  const db = await getDb();
  await db.query("update organizations set rse_option = $2, updated_at = now() where id = $1", [org.id, enabled]);
  await audit("subscription.rse_option", { userId, orgId: org.id, details: { enabled, simulated: !(await getStripe()) } });
}

export async function billingPortalUrl(org: Org) {
  const stripe = await getStripe();
  if (!stripe || !org.stripe_customer_id) return null;
  const s = await stripe.billingPortal.sessions.create({ customer: org.stripe_customer_id, return_url: `${appUrl()}/abonnement` });
  return s.url;
}

/** Onboarding vendeur Stripe Express (KYC géré par Stripe). Le vendeur peut publier avant, mais n'est payé qu'une fois validé. */
export async function connectOnboardingUrl(org: Org, userId: string): Promise<{ url: string; simulated: boolean }> {
  const db = await getDb();
  const stripe = await getStripe();
  if (!stripe) {
    await db.query("update organizations set stripe_onboarded = true, stripe_account_id = coalesce(stripe_account_id, 'acct_simule_' || substr(id::text, 1, 8)) where id = $1", [org.id]);
    await audit("connect.onboarded", { userId, orgId: org.id, details: { simulated: true } });
    return { url: "/app/compte?connect=simule", simulated: true };
  }
  let account = org.stripe_account_id;
  if (!account) {
    const a = await stripe.accounts.create({
      type: "express",
      country: "FR",
      email: org.email ?? undefined,
      business_type: "company",
      capabilities: { transfers: { requested: true } },
      metadata: { organization_id: org.id },
    });
    account = a.id;
    await db.query("update organizations set stripe_account_id = $2 where id = $1", [org.id, account]);
  }
  const link = await stripe.accountLinks.create({
    account,
    type: "account_onboarding",
    refresh_url: `${appUrl()}/parametres?connect=refresh`,
    return_url: `${appUrl()}/parametres?connect=retour`,
  });
  return { url: link.url, simulated: false };
}
