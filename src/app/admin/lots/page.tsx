import Link from "next/link";
import { getDb } from "@/server/db";
import { PageHeader, Table } from "@/components/ui";
import { LotStatusBadge } from "@/components/status-badges";
import { dateFr, eur, materialLabel, weight } from "@/lib/format";
import type { LotStatus } from "@/lib/lot-status";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const lots = await db.query<{ id: string; title: string; material: string; estimated_weight_kg: string; total_price_cents: string; status: LotStatus; source: string; seller: string; created_at: string; legal_qualification: string }>(
    `select l.*, o.name seller from lots l join organizations o on o.id = l.seller_org_id ${sp.statut ? "where l.status = $1" : ""} order by l.created_at desc limit 300`,
    sp.statut ? [sp.statut] : [],
  );
  return (
    <div>
      <PageHeader title="Lots" subtitle={`${lots.length} lots`} actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=lots">⬇ CSV</a>} />
      <Table head={["Lot", "Vendeur", "Matière", "Poids", "Prix", "Qualif.", "Source", "Statut", "Créé"]} rows={lots.map((l) => [<Link key="l" className="underline" href={`/catalogue/${l.id}`}>{l.title}</Link>, l.seller, materialLabel(l.material), weight(l.estimated_weight_kg), eur(l.total_price_cents, { decimals: false }), l.legal_qualification, l.source, <LotStatusBadge key="s" status={l.status} />, dateFr(l.created_at)])} />
    </div>
  );
}
