import { NextResponse, type NextRequest } from "next/server";
import type Stripe from "stripe";
import { getStripe } from "@/server/stripe";
import { getDb } from "@/server/db";
import { cancelPendingTransaction, markPaid } from "@/server/transactions";
import { audit } from "@/server/notify";
import { log } from "@/server/log";

/** Webhooks Stripe (signature vérifiée). Événements : checkout.session.*, account.updated, customer.subscription.* */
export async function POST(req: NextRequest) {
  const stripe = await getStripe();
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!stripe || !secret) return NextResponse.json({ error: "Stripe non configuré" }, { status: 400 });
  let event: Stripe.Event;
  try {
    event = stripe.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }
  const db = await getDb();
  try {
    switch (event.type) {
      case "checkout.session.completed":
      case "checkout.session.async_payment_succeeded": {
        const s = event.data.object;
        if (s.metadata?.kind === "lot_purchase" && s.payment_status === "paid") {
          await markPaid(s.metadata.transaction_id!, { paymentIntentId: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id });
        }
        if (s.metadata?.kind === "subscription" && s.subscription) {
          const sub = typeof s.subscription === "string" ? await stripe.subscriptions.retrieve(s.subscription) : s.subscription;
          await db.query(
            "update organizations set plan = $2, subscription_status = $3, stripe_subscription_id = $4, connector_setup_paid = connector_setup_paid or $2 = 'connecte', updated_at = now() where id = $1",
            [s.metadata.organization_id, s.metadata.plan, sub.status === "trialing" ? "trialing" : "active", sub.id],
          );
          await audit("subscription.activated", { orgId: s.metadata.organization_id, details: { plan: s.metadata.plan } });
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
      case "customer.subscription.updated":
      case "customer.subscription.deleted": {
        const sub = event.data.object;
        const map: Record<string, string> = { active: "active", trialing: "trialing", past_due: "past_due", unpaid: "past_due", canceled: "canceled", incomplete_expired: "canceled" };
        await db.query("update organizations set subscription_status = $2, updated_at = now() where stripe_subscription_id = $1", [sub.id, event.type.endsWith("deleted") ? "canceled" : (map[sub.status] ?? "past_due")]);
        break;
      }
    }
  } catch (e) {
    log.error("stripe.webhook_failed", { type: event.type, error: String(e) });
    return NextResponse.json({ error: "Traitement impossible" }, { status: 500 });
  }
  return NextResponse.json({ received: true });
}
