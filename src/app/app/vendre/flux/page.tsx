import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { listSellerFlows } from "@/server/flows";
import { Badge, Card, EmptyState, Flash, PageHeader } from "@/components/ui";
import { CATEGORY_LABELS, PROFILE_LABELS } from "@/lib/forecast/stats";
import { VISIBILITY_LABELS } from "@/lib/forecast/privacy";
import { fmtQty } from "@/lib/forecast/coverage";

export const metadata = { title: "Mes sources régulières" };

const DAY = ["dim.", "lun.", "mar.", "mer.", "jeu.", "ven.", "sam."];

/** Flux récurrents du vendeur (L1) : regroupement automatique des lots, corrigeable. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const flows = await listSellerFlows(ctx.org.id);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Vendre"
        title="Mes sources régulières"
        subtitle="Vos chutes qui reviennent régulièrement (même matière, même nuance, même épaisseur) sont regroupées en sources régulières. Les acheteurs peuvent les suivre et planifier leurs achats."
      />
      <Flash sp={sp} />
      {flows.length === 0 && <EmptyState chuti="Qu'est-ce qu'une source régulière ?" title="Aucune source régulière pour l'instant">Elle se crée automatiquement dès votre première publication : publiez un lot, nous regroupons ensuite les lots semblables.</EmptyState>}
      <div className="grid gap-3 md:grid-cols-2">
        {flows.map((f) => {
          const fc = f.forecast;
          return (
            <Link key={f.id} href={`/app/vendre/flux/${f.id}`}>
              <Card className="flex flex-col gap-1 p-4 hover:border-line-strong">
                <p className="font-semibold">
                  {f.label} {f.demo && <Badge tone="warning">démo</Badge>} {f.status !== "actif" && <Badge>{f.status}</Badge>}
                </p>
                <p className="text-sm text-text-2">
                  {fc ? (fc.regularity_score != null ? `${CATEGORY_LABELS[fc.category ?? "insuffisant"]} — fiabilité ${fc.regularity_score}/100` : CATEGORY_LABELS[fc.category ?? "insuffisant"]) : "Calcul en attente"}
                  {fc?.profile && fc.profile !== "inconnu" ? ` — ${PROFILE_LABELS[fc.profile]}` : ""}
                </p>
                {fc?.reliability?.stats?.monthlyP50Kg != null && !fc.insufficient && <p className="text-sm">Environ {fmtQty(fc.reliability.stats.monthlyP50Kg)} par mois</p>}
                {f.declared && (
                  <p className="text-sm text-text-2">
                    Déclaré : {f.declared.frequency ?? "rythme libre"}
                    {f.declared.volume_kg ? `, ${fmtQty(f.declared.volume_kg)}` : ""}
                    {f.declared.weekdays?.length ? ` (${f.declared.weekdays.map((d) => DAY[d]).join(", ")})` : ""}
                  </p>
                )}
                <p className="text-xs text-text-3">{f.lots} lot(s) — {f.followers} acheteur(s) suivent — visibilité : {VISIBILITY_LABELS[f.visibility].split(" (")[0]}</p>
              </Card>
            </Link>
          );
        })}
      </div>
    </div>
  );
}
