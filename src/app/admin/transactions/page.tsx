import { getDb } from "@/server/db";
import { Badge, Button, Flash, PageHeader, Table } from "@/components/ui";
import { TxStatusBadge } from "@/components/status-badges";
import { dateFr, eur } from "@/lib/format";
import type { TxStatus } from "@/lib/lot-status";
import { adminReleaseAction } from "@/app/actions/admin";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const txs = await db.query<{ id: string; reference: string; title: string; seller: string; buyer: string; lot_price_cents: string; buyer_total_cents: string; platform_revenue_cents: string; payment_fee_cents: string | null; status: TxStatus; payment_mode: string; logistics: string; auto_release_at: string | null; created_at: string }>(
    `select t.*, l.title, s.name seller, b.name buyer from transactions t join lots l on l.id = t.lot_id join organizations s on s.id = t.seller_org_id join organizations b on b.id = t.buyer_org_id order by t.created_at desc limit 300`,
  );
  return (
    <div>
      <PageHeader title="Transactions" actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=transactions">⬇ CSV</a>} />
      <Flash sp={sp} />
      <Table
        head={["Réf.", "Lot", "Vendeur → acheteur", "Prix lot", "Payé", "Revenu LBC", "Frais de paiement", "Logistique", "Statut", "Auto-libération", ""]}
        rows={txs.map((t) => [
          t.reference, t.title, `${t.seller} → ${t.buyer}`, eur(t.lot_price_cents), eur(t.buyer_total_cents), eur(t.platform_revenue_cents), eur(t.payment_fee_cents ?? 0),
          t.logistics, <span key="s"><TxStatusBadge status={t.status} /> {t.payment_mode === "simule" && <Badge tone="orange">simulé</Badge>}</span>, dateFr(t.auto_release_at),
          ["paye", "a_retirer", "livre", "receptionne"].includes(t.status) ? <form key="r" action={adminReleaseAction}><input type="hidden" name="id" value={t.id} /><input type="hidden" name="force" value="1" /><Button variant="secondary" className="min-h-8 px-2 py-1 text-xs">Forcer la libération</Button></form> : "",
        ])}
      />
    </div>
  );
}
