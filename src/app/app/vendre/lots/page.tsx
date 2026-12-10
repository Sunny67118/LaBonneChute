import Link from "next/link";
import { Camera, CopyPlus, Download } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { getEntitlements } from "@/server/entitlements";
import { Button, ButtonLink, EmptyState, Flash, PageHeader, Table } from "@/components/ui";
import { LotStatusBadge, MaterialSwatch } from "@/components/status-badges";
import { dateFr, eur, materialLabel, weight } from "@/lib/format";
import { pendingChecks, type RepublishChecks } from "@/lib/republish";
import type { LotRow } from "@/server/lots";
import { republishManyAction } from "@/app/actions/republish";

export const metadata = { title: "Mes lots" };

type Row = LotRow & { republish_checks: RepublishChecks | null; available_from: string | null };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const ent = await getEntitlements(ctx.org.id);
  const all = await db.query<Row>("select * from lots where seller_org_id = $1 order by created_at desc", [ctx.org.id]);
  const toConfirm = all.filter((l) => l.status === "brouillon" && pendingChecks(l.republish_checks).length > 0);
  const lots = sp.filtre === "a_confirmer" ? toConfirm : all;
  const multi = ent.canExcelImport;
  return (
    <div>
      <PageHeader
        eyebrow="Vendre"
        title="Mes lots"
        subtitle={`${all.length} lot(s)`}
        actions={
          <>
            <ButtonLink href="/app/vendre/declarer"><Camera aria-hidden className="h-4 w-4" /> Déclarer</ButtonLink>
            {ctx.org.plan !== "essentiel" && <ButtonLink href="/app/vendre/import" variant="secondary">Import Excel</ButtonLink>}
            {ent.canExcelImport && all.length > 0 && (
              <ButtonLink href="/api/import/modele?depuis=mes-lots" variant="secondary"><Download aria-hidden className="h-4 w-4" /> Exporter mes lots comme modèle</ButtonLink>
            )}
          </>
        }
      />
      <Flash sp={sp} />
      {toConfirm.length > 0 && (
        <p className="mb-3 text-sm">
          {sp.filtre === "a_confirmer" ? (
            <Link className="underline" href="/app/vendre/lots">Voir tous les lots</Link>
          ) : (
            <Link className="font-semibold text-accent underline" href="/app/vendre/lots?filtre=a_confirmer">{toConfirm.length} brouillon(s) à confirmer avant publication</Link>
          )}
        </p>
      )}
      {lots.length === 0 ? (
        <EmptyState chuti="Comment déclarer mon premier lot ?" title="Aucun lot pour l'instant" action={<ButtonLink href="/app/vendre/declarer">Déclarer ma première chute</ButtonLink>}>
          Prenez votre benne en photo : on s&apos;occupe de la description et du prix.
        </EmptyState>
      ) : (
        <form action={republishManyAction} className="flex flex-col gap-3">
          <Table
            head={[...(multi ? [<span key="c" className="sr-only">Sélection</span>] : []), "Lot", "Matière", "Poids", "Prix", "Statut", "Source", "Créé le", <span key="a" className="sr-only">Actions</span>]}
            rows={lots.map((l) => {
              const pend = l.status === "brouillon" ? pendingChecks(l.republish_checks) : [];
              return [
                ...(multi && l.status !== "brouillon" ? [<input key="c" type="checkbox" name="ids" value={l.id} aria-label={`Sélectionner ${l.title}`} className="h-5 w-5" />] : multi ? [<span key="c" />] : []),
                <span key="t" className="flex flex-col">
                  <Link href={`/app/vendre/lots/${l.id}`} className="font-semibold underline">{l.title}</Link>
                  {pend.length > 0 && <span className="text-xs text-warning">Brouillon à confirmer ({pend.length})</span>}
                  {l.available_from && new Date(l.available_from) > new Date() && <span className="text-xs text-text-3">Disponible à partir du {dateFr(l.available_from)}</span>}
                </span>,
                <span key="m" className="flex items-center gap-1"><MaterialSwatch material={l.material} />{materialLabel(l.material)}</span>,
                weight(l.estimated_weight_kg),
                eur(l.total_price_cents, { decimals: false }),
                <LotStatusBadge key="s" status={l.status} />,
                l.source,
                dateFr(l.created_at),
                l.status !== "brouillon" ? (
                  <Link key="r" href={`/app/vendre/lots/${l.id}/remettre`} className="inline-flex items-center gap-1 whitespace-nowrap text-sm font-medium text-accent underline">
                    <CopyPlus aria-hidden className="h-4 w-4" /> Remettre en vente
                  </Link>
                ) : <span key="r" />,
              ];
            })}
          />
          {multi ? (
            <div className="sticky bottom-3 flex flex-wrap items-center gap-3 rounded-xl border border-line bg-bg-2 p-3 shadow">
              <Button variant="secondary"><CopyPlus aria-hidden className="h-4 w-4" /> Remettre en vente la sélection</Button>
              <span className="text-xs text-text-3">Crée un brouillon par lot coché (30 au plus) ; photo, quantité et prix restent à confirmer pour chacun.</span>
            </div>
          ) : (
            <p className="text-xs text-text-3">La remise en vente de plusieurs lots à la fois et l&apos;export Excel sont inclus dans les formules Volume et Connecté.</p>
          )}
        </form>
      )}
    </div>
  );
}
