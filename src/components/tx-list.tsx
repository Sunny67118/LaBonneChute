import Link from "next/link";
import { getDb } from "@/server/db";
import { EmptyState, Table } from "./ui";
import { TxStatusBadge } from "./status-badges";
import { dateFr, eur, weight } from "@/lib/format";
import type { TxStatus } from "@/lib/lot-status";

export async function TxList({ orgId, role }: { orgId: string; role: "buyer" | "seller" }) {
  const db = await getDb();
  const rows = await db.query<{ id: string; reference: string; title: string; status: TxStatus; buyer_total_cents: string; seller_net_cents: string; created_at: string; estimated_weight_kg: string; logistics: string }>(
    `select t.*, l.title, l.estimated_weight_kg from transactions t join lots l on l.id = t.lot_id
     where ${role === "buyer" ? "t.buyer_org_id" : "t.seller_org_id"} = $1 order by t.created_at desc`,
    [orgId],
  );
  if (rows.length === 0)
    return <EmptyState title={role === "buyer" ? "Aucun achat pour l'instant" : "Aucune vente pour l'instant"}>{role === "buyer" ? "Parcourez le catalogue ou créez une alerte." : "Publiez un lot : les acheteurs proches sont prévenus automatiquement."}</EmptyState>;
  return (
    <Table
      head={["Lot", "Poids", role === "buyer" ? "Payé" : "Net", "Logistique", "Statut", "Date"]}
      rows={rows.map((r) => [
        <Link key="l" className="font-semibold underline" href={`/${role === "buyer" ? "achats" : "ventes"}/${r.id}`}>{r.title}</Link>,
        weight(r.estimated_weight_kg),
        eur(role === "buyer" ? r.buyer_total_cents : r.seller_net_cents),
        r.logistics === "enlevement" ? "Enlèvement" : "Livraison",
        <TxStatusBadge key="s" status={r.status} />,
        dateFr(r.created_at),
      ])}
    />
  );
}
