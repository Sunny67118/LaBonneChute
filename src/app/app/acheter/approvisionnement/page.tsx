import Link from "next/link";
import { cookies } from "next/headers";
import { requireOrg } from "@/server/auth";
import { listNeeds } from "@/server/supply";
import { listRequirements } from "@/server/requirements";
import { getNumber } from "@/server/settings";
import { Badge, Card, Flash, PageHeader } from "@/components/ui";
import { NeedForm } from "@/components/supply/need-form";
import { NeedWizard } from "@/components/supply/need-wizard";
import { EmptyNeeds } from "@/components/illustrations";
import { Gauge } from "@/components/supply/charts";
import { TrafficLight, verdictLevel } from "@/components/supply/verdict";
import { ViewToggle } from "@/components/supply/view-toggle";
import { Hint } from "@/components/supply/hint";
import { fmtQty } from "@/lib/forecast/coverage";
import { materialLabel } from "@/lib/format";
import { APPRO_VIEW_COOKIE, parseApproView } from "@/lib/appro-view";
import { saveNeedAction } from "@/app/actions/flows";
import { canForecast } from "@/server/forecast-access";
import { ForecastLocked } from "@/components/supply/forecast-locked";
import { AskChuti } from "@/components/chuti/ask-chuti";

export const metadata = { title: "Mon approvisionnement" };

const chances = (p: number) => `${Math.min(10, Math.max(0, Math.round(p * 10)))} chance${Math.round(p * 10) > 1 ? "s" : ""} sur 10`;

/** Mon approvisionnement (N3) : au plus 5 blocs — en-tête, bandeau démo, mes besoins (feu tricolore), nouveau besoin en 3 questions, aide. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const [needs, allowed, target] = await Promise.all([listNeeds(ctx.org.id), canForecast(ctx.org.id), getNumber("coverage_target_probability")]);
  if (!allowed)
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow="Acheter" title="Mon approvisionnement" subtitle="Sachez à l'avance si les chutes de vos voisins couvriront votre besoin." />
        <Flash sp={sp} />
        <ForecastLocked canChange={ctx.role === "owner"} />
        <AskChuti question="Qu'est-ce que je gagne avec Connecté ?" topic="Prévisions verrouillées" step="forecast-locked" label="Qu'est-ce que je gagne avec Connecté ?" className="self-start" />
        {needs.length > 0 && <p className="text-sm text-text-2">Vos besoins enregistrés sont conservés ({needs.map((n) => n.name).join(", ")}) : ils réapparaissent dès que vous repassez à Connecté.</p>}
      </div>
    );
  const mode = parseApproView((await cookies()).get(APPRO_VIEW_COOKIE)?.value);
  const reqs = mode === "detaille" ? await listRequirements(ctx.org.id) : [];
  const demo = needs.some((n) => n.coverage?.demo);
  return (
    <div className="flex flex-col gap-6" data-screen="approvisionnement">
      <PageHeader
        eyebrow="Acheter"
        title="Mon approvisionnement"
        subtitle="Les chutes de vos voisins couvriront-elles votre consommation ? Un verdict par besoin, sur 12 semaines."
        actions={needs.length > 0 ? <ViewToggle mode={mode} back="/app/acheter/approvisionnement" /> : undefined}
      />
      <Flash sp={sp} />
      {demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : sources et historiques fictifs, pas une performance réelle.</p>}

      {needs.length > 0 && (
        <section aria-labelledby="mes-besoins" className="flex flex-col gap-3">
          <h2 id="mes-besoins" className="font-display text-lg font-semibold">Mes besoins<Hint slug="mon-besoin" /></h2>
          <ul className="grid gap-3 md:grid-cols-2">
            {needs.map((n) => {
              const c = n.coverage;
              const level = verdictLevel(c?.probability, target, (c?.sources.length ?? 0) > 0);
              return (
                <li key={n.id}>
                  <Link href={`/app/acheter/approvisionnement/${n.id}`} className="block h-full">
                    <Card className="flex h-full items-center gap-4 p-4 transition-colors hover:border-line-strong">
                      {mode === "detaille" && (c && c.sources.length ? <Gauge value={c.probability} target={target} /> : <div className="grid h-24 w-24 shrink-0 place-items-center rounded-full border border-dashed border-line text-xs text-text-3">—</div>)}
                      <div className="flex min-w-0 flex-col gap-1.5">
                        <p className="font-semibold">{n.name} {!n.active && <Badge>en pause</Badge>}</p>
                        <TrafficLight level={level} size="sm" />
                        <p className="text-sm text-text-2">
                          {level === "unknown" ? "Choisissez une source régulière pour obtenir un verdict." : `${chances(c!.probability)} de recevoir ${fmtQty(Number(n.qty_kg_per_period))} toutes les ${n.period_weeks} sem.`}
                        </p>
                        {mode === "detaille" && <p className="text-xs text-text-3">{materialLabel(n.material)} — {n.links} source{n.links > 1 ? "s" : ""}{c && c.shortfallP90 > 0 ? ` — manque possible : ${fmtQty(c.shortfallP90)}` : ""}</p>}
                      </div>
                    </Card>
                  </Link>
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <Card id="nouveau-besoin">
        {needs.length === 0 && (
          <div className="mb-4 flex flex-col gap-1">
            <EmptyNeeds className="mb-2 h-auto w-40" />
            <p className="font-display text-xl font-semibold">Votre premier besoin, en 3 questions</p>
            <p className="text-sm text-text-2">Dites-nous ce que vous consommez : nous cherchons les sources régulières autour de vous et vous disons, en une phrase, si elles suffiront.</p>
          </div>
        )}
        <NeedWizard action={saveNeedAction} />
        {mode === "detaille" && (
          <details className="mt-4 border-t border-line pt-3">
            <summary className="cursor-pointer text-sm font-medium">Formulaire complet (tolérance, délai de réaction, part captable, alertes)</summary>
            <div className="mt-3"><NeedForm requirements={reqs} action={saveNeedAction} /></div>
          </details>
        )}
      </Card>

      <p className="text-xs text-text-3">
        Les mots vous semblent techniques ? <Link href="/aide/glossaire" className="underline">Glossaire</Link> · <Link href="/aide/radar" className="underline">Comment est calculé le verdict</Link>
      </p>
    </div>
  );
}
