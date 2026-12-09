import { NextResponse, type NextRequest } from "next/server";
import Stripe from "stripe";
import { getStripe } from "@/server/stripe";
import { handleStripeEvent } from "@/server/stripe-events";
import { log } from "@/server/log";

/**
 * Webhooks Stripe : signature vérifiée (STRIPE_WEBHOOK_SECRET), traitement idempotent.
 * Événements : checkout.session.*, account.updated, customer.subscription.created/updated/deleted,
 * invoice.paid, invoice.payment_failed.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.STRIPE_WEBHOOK_SECRET;
  if (!secret) return NextResponse.json({ error: "Stripe non configuré" }, { status: 400 });
  const stripe = await getStripe();
  // La vérification de signature n'appelle pas l'API : une instance locale suffit si la clé secrète est absente.
  const verifier = stripe ?? new Stripe("sk_test_signature_verification_only");
  let event: Stripe.Event;
  try {
    event = verifier.webhooks.constructEvent(await req.text(), req.headers.get("stripe-signature") ?? "", secret);
  } catch {
    log.warn("stripe.webhook_bad_signature", {});
    return NextResponse.json({ error: "Signature invalide" }, { status: 400 });
  }
  try {
    const r = await handleStripeEvent(event, stripe);
    return NextResponse.json({ received: true, duplicate: r.duplicate });
  } catch (e) {
    log.error("stripe.webhook_failed", { type: event.type, error: String(e) });
    return NextResponse.json({ error: "Traitement impossible" }, { status: 500 });
  }
}
