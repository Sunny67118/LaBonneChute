import "server-only";
import type Stripe from "stripe";
import { getDb } from "./db";
import { cancelPendingTransaction, markPaid } from "./transactions";
import { audit } from "./notify";
import { getPlans } from "./settings";
import { bumpEntitlements, markSubscriptionPaid, markSubscriptionPastDue, setupAtActivation } from "./billing";
import type { PlanCode } from "@/lib/pricing";

/**
 * Traitement des webhooks Stripe — IDEMPOTENT : chaque événement est enregistré dans
 * `processed_webhook_events` avant traitement ; un événement rejoué n'a aucun effet.
 * En cas d'erreur, l'enregistrement est retiré pour que Stripe puisse réessayer.
 */
export async function handleStripeEvent(event: Stripe.Event, stripe: Stripe | null): Promise<{ duplicate: boolean }> {
  const db = await getDb();
  const fresh = await db.query<{ id: string }>(
    "insert into processed_webhook_events(id, provider, type) values ($1,'stripe',$2) on conflict (id) do nothing returning id",
    [event.id, event.type],
  );
  if (fresh.length === 0) return { duplicate: true };
  try {
    await dispatch(event, stripe);
  } catch (e) {
    await db.query("delete from processed_webhook_events where id = $1", [event.id]);
    throw e;
  }
  return { duplicate: false };
}

async function orgForSubscription(sub: Stripe.Subscription): Promise<string | null> {
  const db = await getDb();
  const byMeta = sub.metadata?.organization_id;
  if (byMeta) return byMeta;
  const customer = typeof sub.customer === "string" ? sub.customer : sub.customer.id;
  const r = await db.one<{ id: string }>("select id from organizations where stripe_subscription_id = $1 or stripe_customer_id = $2 limit 1", [sub.id, customer]);
  return r?.id ?? null;
}

async function planForPrice(priceId: string | undefined): Promise<PlanCode | null> {
  if (!priceId) return null;
  const plans = await getPlans();
  return plans.find((p) => p.stripe_price_id === priceId)?.code ?? null;
}

const STATUS: Record<string, string> = { active: "active", trialing: "trialing", past_due: "past_due", unpaid: "past_due", canceled: "canceled", incomplete_expired: "canceled", incomplete: "past_due", paused: "canceled" };

/** Synchronise l'organisation sur l'abonnement Stripe (la formule vient du PRIX, source de vérité). */
async function syncSubscription(sub: Stripe.Subscription, deleted: boolean) {
  const db = await getDb();
  const orgId = await orgForSubscription(sub);
  if (!orgId) return;
  const before = await db.one<{ plan: PlanCode; grace_until: string | null }>("select plan, grace_until from organizations where id = $1", [orgId]);
  if (deleted) {
    await db.query(
      `update organizations set plan = 'essentiel', subscription_status = 'canceled', stripe_subscription_id = null, pending_plan = null,
         pending_plan_effective_at = null, current_period_end = null, grace_until = null, updated_at = now() where id = $1`,
      [orgId],
    );
    await audit("subscription.change", { orgId, details: { from: before?.plan, to: "essentiel", plan: "essentiel", source: "stripe", event: "deleted" } });
    await bumpEntitlements(orgId);
    return;
  }
  const item = sub.items.data[0];
  const plan = (await planForPrice(item?.price?.id)) ?? (sub.metadata?.plan as PlanCode | undefined) ?? before?.plan ?? "essentiel";
  const status = STATUS[sub.status] ?? "past_due";
  const periodEnd = item?.current_period_end ? new Date(item.current_period_end * 1000) : null;
  await db.query(
    `update organizations set plan = $2, subscription_status = $3, stripe_subscription_id = $4, current_period_end = $5,
       subscription_trial_ends_at = $6, trial_used = trial_used or $3 = 'trialing',
       pending_plan = case when $7 then 'essentiel' when pending_plan = 'essentiel' then null else pending_plan end,
       pending_plan_effective_at = case when $7 then $5 when pending_plan = 'essentiel' then null else pending_plan_effective_at end,
       connector_setup_paid = connector_setup_paid or ($2 = 'connecte' and not $8), updated_at = now() where id = $1`,
    [orgId, plan, status, sub.id, periodEnd, sub.trial_end ? new Date(sub.trial_end * 1000) : null, sub.cancel_at_period_end, await setupAtActivation()],
  );
  if (status === "past_due") await markSubscriptionPastDue(orgId);
  if (before?.plan !== plan) await audit("subscription.change", { orgId, details: { from: before?.plan, to: plan, plan, source: "stripe", status } });
  await bumpEntitlements(orgId);
}

async function dispatch(event: Stripe.Event, stripe: Stripe | null) {
  const db = await getDb();
  switch (event.type) {
    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded": {
      const s = event.data.object;
      if (s.metadata?.kind === "lot_purchase" && s.payment_status === "paid")
        await markPaid(s.metadata.transaction_id!, { paymentIntentId: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id });
      if (s.metadata?.kind === "subscription" && s.subscription && stripe) {
        const sub = typeof s.subscription === "string" ? await stripe.subscriptions.retrieve(s.subscription) : s.subscription;
        await syncSubscription({ ...sub, metadata: { ...sub.metadata, organization_id: s.metadata.organization_id!, plan: s.metadata.plan! } }, false);
      }
      break;
    }
    case "checkout.session.expired": {
      const s = event.data.object;
      if (s.metadata?.kind === "lot_purchase") await cancelPendingTransaction(s.metadata.transaction_id!);
      break;
    }
    case "account.updated": {
      const a = event.data.object;
      await db.query("update organizations set stripe_onboarded = $2 where stripe_account_id = $1", [a.id, Boolean(a.charges_enabled || a.payouts_enabled)]);
      break;
    }
    case "customer.subscription.created":
    case "customer.subscription.updated":
      await syncSubscription(event.data.object, false);
      break;
    case "customer.subscription.deleted":
      await syncSubscription(event.data.object, true);
      break;
    case "invoice.paid": {
      const inv = event.data.object;
      const customer = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
      const org = customer ? await db.one<{ id: string }>("select id from organizations where stripe_customer_id = $1", [customer]) : null;
      if (org) await markSubscriptionPaid(org.id, inv.period_end ? new Date(inv.period_end * 1000) : null);
      break;
    }
    case "invoice.payment_failed": {
      const inv = event.data.object;
      const customer = typeof inv.customer === "string" ? inv.customer : inv.customer?.id;
      const org = customer ? await db.one<{ id: string }>("select id from organizations where stripe_customer_id = $1", [customer]) : null;
      if (org) await markSubscriptionPastDue(org.id);
      break;
    }
  }
}
