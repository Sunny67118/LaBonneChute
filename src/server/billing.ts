import "server-only";
import type Stripe from "stripe";
import { getDb, type Queryable } from "./db";
import { getStripe, appUrl } from "./stripe";
import { getPlans, getSettings } from "./settings";
import { audit, notify } from "./notify";
import { getEntitlements, getPricingGrid } from "./entitlements";
import type { Org } from "./auth";
import type { PlanCode } from "@/lib/pricing";
import { PLAN_FEATURE_LABELS, PLAN_LABELS, PLAN_RANK, lostFeatures, type PricingGrid } from "@/lib/entitlements";
import { UserError as BusinessError } from "@/lib/errors";

/**
 * Abonnements (Stripe Billing) et onboarding vendeur (Stripe Connect Express).
 * Sans Stripe : simulation explicite, avec EXACTEMENT les mêmes règles de bascule.
 *
 * Règles (complément n°2, § C2) :
 * - montée en gamme : immédiate (prorata Stripe) ;
 * - descente / annulation : à la fin de la période payée, annulable avant l'échéance ;
 * - défaut de paiement : période de grâce (setting grace_period_days), puis retour à Essentiel ;
 * - essai gratuit (1er mois) : une seule fois par organisation ; non converti → Essentiel.
 * Le statut fait foi côté Stripe (webhooks) ; la formule effective est TOUJOURS calculée par getEntitlements.
 */

export type ChangeSource = "user" | "stripe" | "admin" | "cron";
export interface ChangeResult {
  url?: string;
  simulated: boolean;
  kind: "upgrade" | "downgrade" | "same";
  effectiveAt?: string;
}

const PERIOD_DAYS = 30;

/** Frais d'installation Connecté facturés à l'activation du connecteur (première clé API), pas à la souscription. */
export async function setupAtActivation(): Promise<boolean> {
  return (await getSettings()).connector_setup_fee_at_activation !== false;
}

/**
 * Activation effective du connecteur (première clé API d'une organisation Connecté) : facture les frais
 * d'installation une seule fois. Avec Stripe : ligne ajoutée à la prochaine facture ; sans Stripe : simulé.
 */
export async function chargeConnectorSetupIfDue(orgId: string, userId: string | null): Promise<{ charged: boolean; simulated: boolean; cents: number }> {
  const db = await getDb();
  if (!(await setupAtActivation())) return { charged: false, simulated: true, cents: 0 };
  const org = await db.one<{ plan: PlanCode; connector_setup_paid: boolean; stripe_customer_id: string | null }>("select plan, connector_setup_paid, stripe_customer_id from organizations where id = $1", [orgId]);
  if (!org || org.connector_setup_paid || org.plan !== "connecte") return { charged: false, simulated: true, cents: 0 };
  const p = (await getPlans()).find((x) => x.code === "connecte");
  const cents = Number(p?.setup_fee_cents ?? 0);
  // Marqué d'abord (verrou logique) : jamais deux facturations, même en cas de double clic.
  const claimed = await db.one("update organizations set connector_setup_paid = true, updated_at = now() where id = $1 and not connector_setup_paid returning id", [orgId]);
  if (!claimed || cents <= 0) return { charged: false, simulated: true, cents: 0 };
  const stripe = await getStripe();
  if (stripe && org.stripe_customer_id) {
    await stripe.invoiceItems.create({ customer: org.stripe_customer_id, amount: cents, currency: "eur", description: "Frais d'installation du connecteur ERP/MES (une fois)" });
  }
  await audit("subscription.connector_setup_fee", { userId, orgId, targetType: "organization", targetId: orgId, details: { cents, simulated: !(stripe && org.stripe_customer_id) } });
  return { charged: true, simulated: !(stripe && org.stripe_customer_id), cents };
}
const days = (n: number) => new Date(Date.now() + n * 86400_000);
export const frDate = (d: string | Date) => new Date(d).toLocaleDateString("fr-FR", { day: "2-digit", month: "2-digit", year: "numeric", timeZone: "Europe/Paris" });

/** Incrémente la version des droits : les onglets ouverts se rafraîchissent (voir EntitlementsWatcher). */
export async function bumpEntitlements(orgId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  await db.query("update organizations set entitlements_version = entitlements_version + 1, updated_at = now() where id = $1", [orgId]);
}

async function recordChange(orgId: string, from: PlanCode, to: PlanCode, source: ChangeSource, extra: Record<string, unknown> = {}, userId?: string | null, q?: Queryable) {
  await audit("subscription.change", { userId: userId ?? null, orgId, targetType: "organization", targetId: orgId, details: { from, to, plan: to, source, ...extra }, q });
  await bumpEntitlements(orgId, q);
}

/** Date de fin de la période déjà payée (ou de l'essai). */
function periodEnd(org: Org): Date {
  const cands = [org.current_period_end, org.subscription_status === "trialing" ? org.subscription_trial_ends_at : null].filter(Boolean) as string[];
  const d = cands.map((x) => new Date(x)).find((x) => x.getTime() > Date.now());
  return d ?? days(PERIOD_DAYS);
}

/** Ce qui sera désactivé par une descente (affiché AVANT confirmation). */
export function downgradeImpact(from: PlanCode, to: PlanCode, grid?: Pick<PricingGrid, "forecastPlans"> | null): string[] {
  return lostFeatures(from, to, grid).map((f) => PLAN_FEATURE_LABELS[f]);
}

export async function changePlan(org: Org, plan: PlanCode, userId: string | null, source: ChangeSource = "user"): Promise<ChangeResult> {
  const db = await getDb();
  const stripe = await getStripe();
  const plans = await getPlans();
  const p = plans.find((x) => x.code === plan);
  if (!p) throw new BusinessError("Formule inconnue");
  const ent = await getEntitlements(org);
  const current = ent.plan;

  // Même formule : éventuellement, annuler une descente programmée.
  if (plan === current) {
    if (ent.pendingPlan) await cancelPendingDowngrade(org, userId);
    return { simulated: !stripe, kind: "same" };
  }

  // ---------- Montée en gamme : immédiate ----------
  if (PLAN_RANK[plan] > PLAN_RANK[current]) {
    if (stripe) {
      if (!p.stripe_price_id) throw new BusinessError("Prix Stripe non configuré pour cette formule (admin → Grille tarifaire).");
      const sub = org.stripe_subscription_id ? await stripe.subscriptions.retrieve(org.stripe_subscription_id).catch(() => null) : null;
      if (sub && ["active", "trialing", "past_due"].includes(sub.status)) {
        // Abonnement existant : changement de prix immédiat, prorata facturé tout de suite.
        await stripe.subscriptions.update(sub.id, {
          items: [{ id: sub.items.data[0].id, price: p.stripe_price_id }],
          proration_behavior: "always_invoice",
          cancel_at_period_end: false,
          metadata: { organization_id: org.id, plan },
        });
        await db.query(
          "update organizations set plan = $2, pending_plan = null, pending_plan_effective_at = null, connector_setup_paid = connector_setup_paid or ($2 = 'connecte' and not $3) where id = $1",
          [org.id, plan, await setupAtActivation()],
        );
        await recordChange(org.id, current, plan, source, { stripe: true }, userId);
        return { simulated: false, kind: "upgrade" };
      }
      return { url: await subscriptionCheckout(stripe, org, plan, p.stripe_price_id, Number(p.setup_fee_cents)), simulated: false, kind: "upgrade" };
    }
    // Simulation : mêmes effets que le webhook Stripe.
    const settings = await getSettings();
    const keepTrial = org.subscription_status === "trialing" && ent.inTrial;
    const trial = keepTrial || (Boolean(settings.first_month_free) && !org.trial_used);
    const trialEnd = keepTrial ? org.subscription_trial_ends_at : trial ? days(PERIOD_DAYS).toISOString() : null;
    await db.query(
      `update organizations set plan = $2, subscription_status = $3, subscription_trial_ends_at = $4, current_period_end = $5,
         trial_used = trial_used or $6, grace_until = null, pending_plan = null, pending_plan_effective_at = null,
         connector_setup_paid = connector_setup_paid or ($2 = 'connecte' and not $7), updated_at = now() where id = $1`,
      [org.id, plan, trial ? "trialing" : "active", trialEnd, trialEnd ?? days(PERIOD_DAYS).toISOString(), trial, await setupAtActivation()],
    );
    await recordChange(org.id, current, plan, source, { simulated: true, trial }, userId);
    await notify(org.id, {
      kind: "subscription",
      title: `Formule ${p.label} activée${trial ? " (1er mois offert)" : ""}`,
      body: `Effet immédiat : commission vendeur ${Math.round(Number(p.seller_commission_rate) * 100)} % sur vos prochaines ventes. Les ventes déjà engagées gardent leurs conditions.`,
      link: "/app/abonnement",
      email: true,
    });
    return { simulated: true, kind: "upgrade" };
  }

  // ---------- Descente en gamme : à la fin de la période payée ----------
  const effectiveAt = periodEnd(org);
  if (stripe && org.stripe_subscription_id) {
    const sub = await stripe.subscriptions.retrieve(org.stripe_subscription_id).catch(() => null);
    const end = sub?.items.data[0]?.current_period_end;
    if (end) effectiveAt.setTime(end * 1000);
    // Vers Essentiel : résiliation à l'échéance. Vers Volume : le changement de prix est appliqué à l'échéance par le cron.
    if (sub && plan === "essentiel") await stripe.subscriptions.update(sub.id, { cancel_at_period_end: true });
  }
  await db.query("update organizations set pending_plan = $2, pending_plan_effective_at = $3, updated_at = now() where id = $1", [org.id, plan, effectiveAt]);
  await audit("subscription.downgrade_scheduled", { userId, orgId: org.id, targetType: "organization", targetId: org.id, details: { from: current, to: plan, source, effective_at: effectiveAt.toISOString(), simulated: !stripe } });
  await bumpEntitlements(org.id);
  const grid = await getPricingGrid();
  const lost = downgradeImpact(current, plan, grid);
  const losesForecast = lostFeatures(current, plan, grid).includes("forecast");
  await notify(org.id, {
    kind: "subscription",
    title: `Vous gardez ${PLAN_LABELS[current]} jusqu'au ${frDate(effectiveAt)}`,
    body: `Passage à ${p.label} programmé à cette date.${lost.length ? ` Seront suspendus : ${lost.join(", ")}.` : ""}${losesForecast ? ` Vous perdrez l'accès aux prévisions le ${frDate(effectiveAt)} ; vos besoins et sources suivies sont conservés et redeviennent visibles si vous revenez à Connecté.` : ""} Vous pouvez annuler ce changement d'ici là.`,
    link: "/app/abonnement",
    email: true,
  });
  return { simulated: !stripe, kind: "downgrade", effectiveAt: effectiveAt.toISOString() };
}

async function subscriptionCheckout(stripe: Stripe, org: Org, plan: PlanCode, priceId: string, setupFeeCents: number) {
  const db = await getDb();
  const settings = await getSettings();
  let customer = org.stripe_customer_id;
  if (!customer) {
    const c = await stripe.customers.create({ name: org.name, email: org.email ?? undefined, metadata: { organization_id: org.id } });
    customer = c.id;
    await db.query("update organizations set stripe_customer_id = $2 where id = $1", [org.id, customer]);
  }
  const lineItems: Stripe.Checkout.SessionCreateParams.LineItem[] = [{ price: priceId, quantity: 1 }];
  // Frais d'installation Connecté : prix ponctuel ajouté à la première facture, sauf s'ils sont facturés
  // à l'activation effective du connecteur (réglage connector_setup_fee_at_activation, par défaut).
  if (plan === "connecte" && !org.connector_setup_paid && setupFeeCents > 0 && !settings.connector_setup_fee_at_activation)
    lineItems.push({ quantity: 1, price_data: { currency: "eur", unit_amount: setupFeeCents, product_data: { name: "Frais d'installation du connecteur ERP/MES (une fois)" } } });
  const session = await stripe.checkout.sessions.create({
    mode: "subscription",
    customer,
    locale: "fr",
    line_items: lineItems,
    subscription_data: {
      ...(settings.first_month_free && !org.trial_used ? { trial_period_days: PERIOD_DAYS } : {}),
      metadata: { organization_id: org.id, plan },
    },
    metadata: { kind: "subscription", organization_id: org.id, plan },
    success_url: `${appUrl()}/app/abonnement?ok=1`,
    cancel_url: `${appUrl()}/app/abonnement`,
  });
  return session.url!;
}

/** Annule une descente programmée (avant son échéance). */
export async function cancelPendingDowngrade(org: Org, userId: string | null) {
  const db = await getDb();
  if (!org.pending_plan) return;
  const stripe = await getStripe();
  if (stripe && org.stripe_subscription_id) await stripe.subscriptions.update(org.stripe_subscription_id, { cancel_at_period_end: false }).catch(() => null);
  await db.query("update organizations set pending_plan = null, pending_plan_effective_at = null, updated_at = now() where id = $1", [org.id]);
  await audit("subscription.downgrade_cancelled", { userId, orgId: org.id, targetType: "organization", targetId: org.id, details: { kept: org.plan, cancelled: org.pending_plan } });
  await bumpEntitlements(org.id);
}

/** Admin : forcer une formule (essai, geste commercial). Motif obligatoire, journalisé. */
export async function adminForcePlan(orgId: string, plan: PlanCode, opts: { adminId: string; reason: string; trialDays?: number }) {
  const reason = opts.reason.trim();
  if (reason.length < 5) throw new BusinessError("Indiquez un motif (5 caractères minimum).");
  const db = await getDb();
  const before = await getEntitlements(orgId, db);
  const trial = (opts.trialDays ?? 0) > 0;
  const end = trial ? days(opts.trialDays!) : days(PERIOD_DAYS);
  await db.query(
    `update organizations set plan = $2, subscription_status = $3, subscription_trial_ends_at = $4, current_period_end = $5,
       grace_until = null, pending_plan = null, pending_plan_effective_at = null, updated_at = now() where id = $1`,
    [orgId, plan, plan === "essentiel" ? "none" : trial ? "trialing" : "active", trial ? end : null, plan === "essentiel" ? null : end],
  );
  await recordChange(orgId, before.plan, plan, "admin", { reason, trial_days: opts.trialDays ?? 0 }, opts.adminId);
  await notify(orgId, { kind: "subscription", title: `Formule ${PLAN_LABELS[plan]} appliquée par l'équipe La Bonne Chute`, body: trial ? `Essai jusqu'au ${frDate(end)}.` : undefined, link: "/app/abonnement" });
}

/** Défaut de paiement : période de grâce + alerte. */
export async function markSubscriptionPastDue(orgId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const graceDays = Number((await getSettings(db)).grace_period_days ?? 7);
  const org = await db.one<{ grace_until: string | null; plan: PlanCode }>("select grace_until, plan from organizations where id = $1", [orgId]);
  if (!org) return;
  const graceUntil = org.grace_until ? new Date(org.grace_until) : days(graceDays);
  await db.query("update organizations set subscription_status = 'past_due', grace_until = $2, updated_at = now() where id = $1", [orgId, graceUntil]);
  await audit("subscription.past_due", { orgId, details: { grace_until: graceUntil.toISOString() }, q: db });
  await bumpEntitlements(orgId, db);
  if (!org.grace_until)
    await notify(
      orgId,
      {
        kind: "subscription.past_due",
        title: "Paiement de l'abonnement refusé",
        body: `Mettez à jour votre moyen de paiement avant le ${frDate(graceUntil)}. Sans régularisation, votre organisation repassera en Essentiel (commission vendeur 6 %).`,
        link: "/app/abonnement",
        email: true,
      },
      db,
    );
}

/** Facture payée : abonnement actif, fin de grâce, nouvelle période. */
export async function markSubscriptionPaid(orgId: string, periodEndAt: Date | null, q?: Queryable) {
  const db = q ?? (await getDb());
  await db.query(
    "update organizations set subscription_status = 'active', grace_until = null, current_period_end = coalesce($2, current_period_end), updated_at = now() where id = $1",
    [orgId, periodEndAt],
  );
  await bumpEntitlements(orgId, db);
}

/**
 * Tâche planifiée : matérialise les échéances (les droits sont DÉJÀ corrects avant, car calculés à la volée).
 * - descente arrivée à échéance → formule mise à jour (+ Stripe : changement de prix sans prorata) ;
 * - essai non converti (simulation) → Essentiel ;
 * - impayé après grâce → Essentiel.
 */
export async function applyDueSubscriptionChanges(): Promise<{ downgrades: number; trials: number; graces: number }> {
  const db = await getDb();
  const stripe = await getStripe();
  const plans = await getPlans(db);
  const out = { downgrades: 0, trials: 0, graces: 0 };

  const due = await db.query<{ id: string; plan: PlanCode; pending_plan: PlanCode; stripe_subscription_id: string | null }>(
    "select id, plan, pending_plan, stripe_subscription_id from organizations where pending_plan is not null and pending_plan_effective_at <= now()",
  );
  for (const o of due) {
    if (stripe && o.stripe_subscription_id && o.pending_plan !== "essentiel") {
      const price = plans.find((p) => p.code === o.pending_plan)?.stripe_price_id;
      const sub = await stripe.subscriptions.retrieve(o.stripe_subscription_id).catch(() => null);
      if (price && sub) await stripe.subscriptions.update(sub.id, { items: [{ id: sub.items.data[0].id, price }], proration_behavior: "none", metadata: { organization_id: o.id, plan: o.pending_plan } });
    }
    const toEss = o.pending_plan === "essentiel";
    await db.query(
      `update organizations set plan = pending_plan, pending_plan = null, pending_plan_effective_at = null,
         subscription_status = case when $2 then 'none' else subscription_status end,
         stripe_subscription_id = case when $2 then null else stripe_subscription_id end,
         current_period_end = case when $2 then null else current_period_end end
       where id = $1`,
      [o.id, toEss],
    );
    await recordChange(o.id, o.plan, o.pending_plan, "cron", { scheduled: true });
    await notify(o.id, {
      kind: "subscription",
      title: `Vous êtes passé en formule ${PLAN_LABELS[o.pending_plan]}`,
      body: toEss ? "Commission vendeur de 6 % sur vos prochaines ventes. L'import Excel et l'API sont suspendus (vos données sont conservées)." : undefined,
      link: "/app/abonnement",
      email: true,
    });
    out.downgrades++;
  }

  const trials = await db.query<{ id: string; plan: PlanCode }>(
    "select id, plan from organizations where subscription_status = 'trialing' and stripe_subscription_id is null and subscription_trial_ends_at <= now()",
  );
  for (const o of trials) {
    await db.query("update organizations set subscription_status = 'none', plan = 'essentiel', subscription_trial_ends_at = null, current_period_end = null where id = $1", [o.id]);
    await recordChange(o.id, o.plan, "essentiel", "cron", { trial_expired: true });
    await notify(o.id, { kind: "subscription", title: "Fin de votre mois d'essai", body: "Votre organisation est repassée en Essentiel. Vous pouvez reprendre un abonnement à tout moment.", link: "/app/abonnement", email: true });
    out.trials++;
  }

  const graces = await db.query<{ id: string; plan: PlanCode }>(
    "select id, plan from organizations where subscription_status = 'past_due' and grace_until <= now() and plan <> 'essentiel'",
  );
  for (const o of graces) {
    await db.query("update organizations set plan = 'essentiel', subscription_status = 'canceled', grace_until = null, pending_plan = null, pending_plan_effective_at = null where id = $1", [o.id]);
    await recordChange(o.id, o.plan, "essentiel", "cron", { grace_expired: true });
    await notify(o.id, { kind: "subscription", title: "Abonnement suspendu : retour en Essentiel", body: "La période de grâce est terminée sans régularisation du paiement. Commission vendeur de 6 % sur vos prochaines ventes.", link: "/app/abonnement", email: true });
    out.graces++;
  }
  return out;
}

export async function setRseOption(org: Org, enabled: boolean, userId: string) {
  const db = await getDb();
  await db.query("update organizations set rse_option = $2, updated_at = now() where id = $1", [org.id, enabled]);
  await audit("subscription.rse_option", { userId, orgId: org.id, details: { enabled, simulated: !(await getStripe()) } });
  await bumpEntitlements(org.id);
}

export async function billingPortalUrl(org: Org) {
  const stripe = await getStripe();
  if (!stripe || !org.stripe_customer_id) return null;
  const s = await stripe.billingPortal.sessions.create({ customer: org.stripe_customer_id, return_url: `${appUrl()}/app/abonnement` });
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
    refresh_url: `${appUrl()}/app/compte?connect=refresh`,
    return_url: `${appUrl()}/app/compte?connect=retour`,
  });
  return { url: link.url, simulated: false };
}
