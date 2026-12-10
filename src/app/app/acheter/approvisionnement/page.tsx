import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { listNeeds } from "@/server/supply";
import { listRequirements } from "@/server/requirements";
import { getNumber } from "@/server/settings";
import { Badge, Card, EmptyState, Flash, PageHeader } from "@/components/ui";
import { NeedForm } from "@/components/supply/need-form";
import { Gauge } from "@/components/supply/charts";
import { fmtQty } from "@/lib/forecast/coverage";
import { materialLabel } from "@/lib/format";
import { saveNeedAction } from "@/app/actions/flows";
import { canForecast } from "@/server/forecast-access";
import { ForecastLocked } from "@/components/supply/forecast-locked";

export const metadata = { title: "Approvisionnement" };

/** Radar d'approvisionnement (L3 niveau 2) : besoins de l'acheteur et probabilité de les couvrir. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const [needs, reqs, target, allowed] = await Promise.all([listNeeds(ctx.org.id), listRequirements(ctx.org.id), getNumber("coverage_target_probability"), canForecast(ctx.org.id)]);
  if (!allowed)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Acheter" title="Mon approvisionnement" subtitle="Sachez à l'avance si les chutes de vos voisins couvriront votre besoin." />
        <Flash sp={sp} />
        <ForecastLocked canChange={ctx.role === "owner"} />
        {needs.length > 0 && <p className="text-sm text-text-2">Vos besoins enregistrés sont conservés ({needs.map((n) => n.name).join(", ")}) : ils réapparaissent dès que vous repassez à Connecté.</p>}
      </div>
    );
  const demo = needs.some((n) => n.coverage?.demo);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Acheter"
        title="Approvisionnement"
        subtitle="Décrivez ce que vous consommez, rattachez des sources récurrentes : nous estimons la probabilité de couvrir votre besoin sur les 12 prochaines semaines."
      />
      <Flash sp={sp} />
      {demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : sources et historiques synthétiques, pas une performance réelle.</p>}
      <div className="grid gap-3 md:grid-cols-2">
        {needs.length === 0 && <EmptyState title="Aucun besoin">Créez votre premier besoin ci-dessous.</EmptyState>}
        {needs.map((n) => {
          const c = n.coverage;
          const risk = c ? (c.probability >= target ? { t: "Couvert", tone: "green" as const } : c.probability >= 0.7 ? { t: "À surveiller", tone: "warning" as const } : { t: "Risque de manque", tone: "red" as const }) : null;
          return (
            <Link key={n.id} href={`/app/acheter/approvisionnement/${n.id}`} className="block">
              <Card className="flex items-center gap-4 p-4 transition-colors hover:border-line-strong">
                {c && c.sources.length ? <Gauge value={c.probability} target={target} /> : <div className="grid h-24 w-24 place-items-center rounded-full border border-dashed border-line text-xs text-text-3">—</div>}
                <div className="flex min-w-0 flex-col gap-1">
                  <p className="font-semibold">{n.name} {!n.active && <Badge>en pause</Badge>}</p>
                  <p className="text-sm text-text-2">{materialLabel(n.material)} — {fmtQty(Number(n.qty_kg_per_period))} toutes les {n.period_weeks} semaine{n.period_weeks > 1 ? "s" : ""}</p>
                  <p className="text-sm text-text-2">{n.links} source{n.links > 1 ? "s" : ""} rattachée{n.links > 1 ? "s" : ""}{n.requirement_name ? ` — ${n.requirement_name}` : ""}</p>
                  {risk && c!.sources.length > 0 && <span><Badge tone={risk.tone}>{risk.t}</Badge>{c!.shortfallP90 > 0 && <span className="ml-2 text-xs text-text-2">manque possible : {fmtQty(c!.shortfallP90)}</span>}</span>}
                  {n.links === 0 && <span className="text-sm text-accent underline">Rattacher des sources</span>}
                </div>
              </Card>
            </Link>
          );
        })}
      </div>
      <Card>
        <h2 className="mb-3 font-display text-lg font-semibold">Nouveau besoin</h2>
        <NeedForm requirements={reqs} action={saveNeedAction} />
      </Card>
    </div>
  );
}
