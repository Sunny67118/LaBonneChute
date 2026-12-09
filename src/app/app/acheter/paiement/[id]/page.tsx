import { notFound, redirect } from "next/navigation";
import { Clock, FileText, Scale, ShieldCheck } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { isStripeEnabled } from "@/server/stripe";
import { Alert, Card, Flash, PageHeader } from "@/components/ui";
import { MaterialArt } from "@/components/material-art";
import { EscrowLock } from "@/components/tx-motion";
import { PayButton } from "@/components/pay-button";
import { eur, weight } from "@/lib/format";
import { simulatePaymentAction } from "@/app/actions/transactions";

export const metadata = { title: "Paiement" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const tx = await db.one<{ id: string; status: string; reference: string; title: string; material: string; form: string | null; estimated_weight_kg: string; lot_id: string; lot_price_cents: string; buyer_fee_cents: string; delivery_cost_cents: string; buyer_total_cents: string }>(
    "select t.*, l.title, l.material, l.form, l.estimated_weight_kg from transactions t join lots l on l.id = t.lot_id where t.id = $1 and t.buyer_org_id = $2",
    [id, ctx.org.id],
  );
  if (!tx) notFound();
  if (tx.status !== "en_attente_paiement") redirect(`/app/acheter/achats/${id}`);
  const stripe = isStripeEnabled();
  return (
    <div className="mx-auto max-w-4xl">
      <PageHeader eyebrow="Acheter" title="Paiement" subtitle={tx.title} />
      <Flash sp={sp} />
      {!stripe && (
        <div className="mb-4">
          <Alert>
            <strong>Paiement simulé</strong> — aucune clé Stripe n&apos;est configurée. Aucun argent n&apos;est débité. Le reste du parcours (documents, libération) est identique.
          </Alert>
        </div>
      )}
      <div className="grid gap-4 md:grid-cols-[1.1fr_1fr]">
        <Card className="flex flex-col gap-4">
          <div className="flex items-center gap-4">
            <MaterialArt material={tx.material} form={tx.form} seed={tx.lot_id} className="h-20 w-20 rounded-xl" />
            <div>
              <p className="font-semibold">{tx.title}</p>
              <p className="text-sm text-text-2">{weight(tx.estimated_weight_kg)} estimés · réf. <span className="tabular">{tx.reference}</span></p>
            </div>
          </div>
          <dl className="tabular grid grid-cols-[1fr_auto] gap-2 border-t border-line pt-4 text-sm">
            <dt className="text-text-2">Prix affiché</dt><dd>{eur(tx.lot_price_cents)}</dd>
            <dt className="text-text-2">Frais de service</dt><dd>{eur(tx.buyer_fee_cents)}</dd>
            {Number(tx.delivery_cost_cents) > 0 && (<><dt className="text-text-2">Livraison (prix transporteur)</dt><dd>{eur(tx.delivery_cost_cents)}</dd></>)}
            <dt className="border-t border-line pt-2 text-base font-semibold">Total</dt>
            <dd className="border-t border-line pt-2 font-display text-2xl font-bold">{eur(tx.buyer_total_cents)}</dd>
          </dl>
          <form action={simulatePaymentAction}>
            <input type="hidden" name="tx_id" value={tx.id} />
            <PayButton>Confirmer le paiement simulé</PayButton>
          </form>
          <p className="flex items-center gap-1.5 text-xs text-text-3"><Clock aria-hidden className="h-3.5 w-3.5" /> Sans paiement sous 2 heures, la réservation est annulée et le lot remis en ligne.</p>
        </Card>
        <Card className="flex flex-col gap-4">
          <EscrowLock state="pending" />
          <ul className="flex flex-col gap-3 text-sm">
            <li className="flex gap-3"><ShieldCheck aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><span><strong>Fonds retenus</strong> jusqu&apos;à votre confirmation de réception. Aucune donnée de carte ne passe par nos serveurs.</span></li>
            <li className="flex gap-3"><Scale aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><span><strong>La pesée fait foi</strong> : le montant est ajusté au poids réel.</span></li>
            <li className="flex gap-3"><FileText aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" /><span><strong>Documents générés</strong> dès le paiement : certificat de cession et facture.</span></li>
          </ul>
        </Card>
      </div>
    </div>
  );
}
