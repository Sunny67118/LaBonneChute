import { requireOrg } from "@/server/auth";
import { Flash } from "@/components/ui";
import { TransactionView } from "@/components/transaction-view";
import { getDb } from "@/server/db";
import { markPaid } from "@/server/transactions";
import { getStripe } from "@/server/stripe";

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  // Retour de Stripe Checkout : on vérifie la session côté serveur (le webhook reste la source de vérité).
  if (sp.paiement === "ok") {
    const stripe = await getStripe();
    const db = await getDb();
    const tx = await db.one<{ stripe_checkout_session_id: string | null; status: string }>("select stripe_checkout_session_id, status from transactions where id = $1", [id]);
    if (stripe && tx?.stripe_checkout_session_id && tx.status === "en_attente_paiement") {
      const s = await stripe.checkout.sessions.retrieve(tx.stripe_checkout_session_id);
      if (s.payment_status === "paid") await markPaid(id, { paymentIntentId: typeof s.payment_intent === "string" ? s.payment_intent : s.payment_intent?.id });
    }
  }
  return (
    <>
      <Flash sp={sp} />
      <TransactionView txId={id} org={ctx.org} role="seller" />
    </>
  );
}
