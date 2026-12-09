import Link from "next/link";
import { Camera } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { ButtonLink, EmptyState, Flash, PageHeader, Table } from "@/components/ui";
import { LotStatusBadge, MaterialSwatch } from "@/components/status-badges";
import { dateFr, eur, materialLabel, weight } from "@/lib/format";
import type { LotRow } from "@/server/lots";

export const metadata = { title: "Mes lots" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const lots = await db.query<LotRow>("select * from lots where seller_org_id = $1 order by created_at desc", [ctx.org.id]);
  return (
    <div>
      <PageHeader eyebrow="Vendre" title="Mes lots" subtitle={`${lots.length} lot(s)`} actions={<><ButtonLink href="/app/vendre/declarer"><Camera aria-hidden className="h-4 w-4" /> Déclarer</ButtonLink>{ctx.org.plan !== "essentiel" && <ButtonLink href="/app/vendre/import" variant="secondary">Import Excel</ButtonLink>}</>} />
      <Flash sp={sp} />
      {lots.length === 0 ? (
        <EmptyState title="Aucun lot pour l'instant" action={<ButtonLink href="/app/vendre/declarer">Déclarer ma première chute</ButtonLink>}>
          Prenez votre benne en photo : on s&apos;occupe de la description et du prix.
        </EmptyState>
      ) : (
        <Table
          head={["Lot", "Matière", "Poids", "Prix", "Statut", "Source", "Créé le"]}
          rows={lots.map((l) => [
            <Link key="t" href={`/app/vendre/lots/${l.id}`} className="font-semibold underline">{l.title}</Link>,
            <span key="m" className="flex items-center gap-1"><MaterialSwatch material={l.material} />{materialLabel(l.material)}</span>,
            weight(l.estimated_weight_kg),
            eur(l.total_price_cents, { decimals: false }),
            <LotStatusBadge key="s" status={l.status} />,
            l.source,
            dateFr(l.created_at),
          ])}
        />
      )}
    </div>
  );
}
