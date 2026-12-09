import { notFound, redirect } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { isStripeEnabled } from "@/server/stripe";
import { Alert, Button, Card, Flash, PageHeader } from "@/components/ui";
import { eur } from "@/lib/format";
import { simulatePaymentAction } from "@/app/actions/transactions";

export const metadata = { title: "Paiement" };

export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const tx = await db.one<{ id: string; status: string; reference: string; title: string; lot_price_cents: string; buyer_fee_cents: string; delivery_cost_cents: string; buyer_total_cents: string }>(
    "select t.*, l.title from transactions t join lots l on l.id = t.lot_id where t.id = $1 and t.buyer_org_id = $2",
    [id, ctx.org.id],
  );
  if (!tx) notFound();
  if (tx.status !== "en_attente_paiement") redirect(`/app/acheter/achats/${id}`);
  return (
    <div className="mx-auto max-w-md">
      <PageHeader title="Paiement" subtitle={tx.title} />
      <Flash sp={sp} />
      {!isStripeEnabled() && <Alert>⚠ <strong>PAIEMENT SIMULÉ</strong> — aucune clé Stripe n&apos;est configurée. Aucun argent n&apos;est débité. Le reste du parcours (documents, libération) est identique.</Alert>}
      <Card className="mt-4">
        <dl className="grid grid-cols-[1fr_auto] gap-1.5 text-sm">
          <dt>Prix du lot</dt><dd>{eur(tx.lot_price_cents)}</dd>
          <dt>Frais de service</dt><dd>{eur(tx.buyer_fee_cents)}</dd>
          {Number(tx.delivery_cost_cents) > 0 && (<><dt>Livraison (prix transporteur)</dt><dd>{eur(tx.delivery_cost_cents)}</dd></>)}
          <dt className="text-base font-bold">Total</dt><dd className="text-base font-bold">{eur(tx.buyer_total_cents)}</dd>
        </dl>
        <form action={simulatePaymentAction} className="mt-4">
          <input type="hidden" name="tx_id" value={tx.id} />
          <Button type="submit" className="w-full">Confirmer le paiement simulé</Button>
        </form>
        <p className="mt-2 text-xs text-muted">Sans paiement sous 2 heures, la réservation est annulée et le lot remis en ligne.</p>
      </Card>
    </div>
  );
}
