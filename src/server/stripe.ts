import "server-only";
import type Stripe from "stripe";

/**
 * Stripe (Connect Express + Billing). Sans STRIPE_SECRET_KEY → null : l'application bascule
 * en « paiement simulé » clairement étiqueté, avec la même machine d'états.
 */
let client: Stripe | null | undefined;

export async function getStripe(): Promise<Stripe | null> {
  if (client !== undefined) return client;
  const key = process.env.STRIPE_SECRET_KEY;
  if (!key) {
    client = null;
    return null;
  }
  const { default: StripeCtor } = await import("stripe");
  client = new StripeCtor(key);
  return client;
}

export const isStripeEnabled = () => Boolean(process.env.STRIPE_SECRET_KEY);
export const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
