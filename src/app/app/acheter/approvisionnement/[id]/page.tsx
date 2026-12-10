import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { needDetail, scenarioCoverage, type SafeCoverage } from "@/server/supply";
import { listRequirements } from "@/server/requirements";
import { getNumber } from "@/server/settings";
import { Badge, Button, Card, Flash, Input, PageHeader, Select } from "@/components/ui";
import { NeedForm } from "@/components/supply/need-form";
import { CoverageChart, Gauge, SharesDonut } from "@/components/supply/charts";
import { fmtQty } from "@/lib/forecast/coverage";
import { materialLabel } from "@/lib/format";
import { linkFlowAction, needOpAction, saveNeedAction } from "@/app/actions/flows";
import { canForecast } from "@/server/forecast-access";
import { ForecastLocked } from "@/components/supply/forecast-locked";

export const metadata = { title: "Besoin d'approvisionnement" };

const pct = (x: number) => `${Math.round(x * 100)} %`;

/** Détail d'un besoin : couverture probabiliste, dépendance, calendrier des dépôts, recommandations, scénarios. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  if (!(await canForecast(ctx.org.id)))
    return (
      <div className="flex flex-col gap-6">
        <PageHeader eyebrow={<Link href="/app/acheter/approvisionnement" className="underline">Mon approvisionnement</Link>} title="Mon besoin" />
        <ForecastLocked canChange={ctx.role === "owner"} />
      </div>
    );
  const d = await needDetail(ctx.org.id, id);
  if (!d) notFound();
  const target = await getNumber("coverage_target_probability");
  const { need } = d;

  // Scénario « et si… » : paramètres d'URL validés côté serveur (Zod), calcul à la demande.
  const hasScenario = !!(sp.retirer || sp.facteur || sp.part || sp.ajouter);
  let scenario: SafeCoverage | null = null;
  let scenarioError: string | null = null;
  if (hasScenario) {
    try {
      scenario = await scenarioCoverage(ctx.org.id, id, {
        removeFlowIds: sp.retirer ? [sp.retirer] : undefined,
        needFactor: sp.facteur ? Number(sp.facteur) : undefined,
        shareOverride: sp.part ? Number(sp.part) / 100 : undefined,
        addFlowIds: sp.ajouter ? [sp.ajouter] : undefined,
      });
    } catch {
      scenarioError = "Scénario invalide : vérifiez les valeurs saisies.";
    }
  }
  const c = d.coverage;
  const shown = scenario ?? c;
  const reqs = sp.modifier ? await listRequirements(ctx.org.id) : [];
  const capLabel = { saisie: "saisie par vous", historique: "estimée d'après vos achats", defaut: "valeur prudente par défaut (à valider)" }[c.capturable.source];

  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow={<Link href="/app/acheter/approvisionnement" className="underline">Approvisionnement</Link>}
        title={need.name}
        subtitle={`${materialLabel(need.material)} — ${fmtQty(Number(need.qty_kg_per_period))} toutes les ${need.period_weeks} semaine(s), tolérance ${need.tolerance_pct} %, rayon ${need.radius_km} km`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link href={`?modifier=1`} className="rounded-lg px-3 py-2 text-sm font-medium hover:bg-bg-3">Modifier</Link>
            <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="recompute" /><Button variant="secondary">Recalculer</Button></form>
            <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="toggle" /><Button variant="secondary">{need.active ? "Mettre en pause" : "Réactiver"}</Button></form>
            <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="delete" /><Button variant="ghost">Supprimer</Button></form>
          </div>
        }
      />
      <Flash sp={sp} />
      {c.demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : sources et historiques synthétiques. Ces chiffres illustrent la méthode ; ce n&apos;est pas une performance réelle.</p>}
      {sp.modifier && (
        <Card>
          <h2 className="mb-3 font-display text-lg font-semibold">Modifier le besoin</h2>
          <NeedForm need={need} requirements={reqs} action={saveNeedAction} />
        </Card>
      )}

      {c.sources.length === 0 ? (
        <Card><p>Aucune source rattachée. Choisissez ci-dessous des sources compatibles pour estimer votre couverture.</p></Card>
      ) : (
        <>
          {scenario && (
            <p className="rounded-xl border border-info/40 bg-info/10 px-4 py-2 text-sm">
              <strong>Scénario simulé</strong> (non enregistré) : probabilité {pct(scenario.probability)} contre {pct(c.probability)} aujourd&apos;hui. <Link href="?" className="underline">Revenir à la situation actuelle</Link>
            </p>
          )}
          <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <Card className="flex flex-col gap-3">
              <h2 className="font-display text-lg font-semibold">Couverture prévue sur {shown.horizon} semaines</h2>
              <CoverageChart weeks={shown.weeks} stack={shown.stack} total={shown.total} needCum={shown.needCum} />
              <p className="text-xs text-text-2">
                Part captable : {pct(c.capturable.share)} ({capLabel}). Les sources dont le vendeur limite la visibilité, ou qui ont trop peu de dépôts, sont regroupées dans « Autres sources ». Valeurs arrondies.
              </p>
            </Card>
            <div className="flex flex-col gap-4">
              <Card className="flex items-center gap-4">
                <Gauge value={shown.probability} target={target} />
                <div className="text-sm">
                  <p className="font-semibold">Probabilité de couvrir le besoin</p>
                  <p className="text-text-2">sur {shown.horizon} semaines, à {100 - need.tolerance_pct} % près.</p>
                  {shown.shortfallP90 > 0 && <p className="mt-1">Manque possible : <strong>{fmtQty(shown.shortfallP50)}</strong> (médiane), jusqu&apos;à <strong>{fmtQty(shown.shortfallP90)}</strong> dans 9 cas sur 10.</p>}
                  {shown.firstRiskWeek && shown.probability < target && <p className="mt-1 text-warning">Risque à partir de la semaine {shown.firstRiskWeek}.</p>}
                </div>
              </Card>
              <Card>
                <h2 className="mb-2 font-semibold">Dépendance</h2>
                <SharesDonut shares={shown.shares} order={shown.stack.map((s) => s.id)} />
                <p className="mt-2 text-xs text-text-2">Indice de concentration : {shown.hhi.toLocaleString("fr-FR")} (1 = une seule source).</p>
              </Card>
            </div>
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <Card>
              <h2 className="mb-2 font-display text-lg font-semibold">Recommandations</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {shown.recommendations.map((r, i) => (
                  <li key={i} className="flex gap-2"><Badge tone={r.kind === "ok" ? "green" : r.kind === "acheter_neuf" ? "red" : "warning"}>{{ ok: "OK", acheter_neuf: "Commander", dependance: "Dépendance", deuxieme_source: "Source", surveiller: "Surveiller" }[r.kind]}</Badge><span>{r.text}</span></li>
                ))}
              </ul>
              {shown.sensitivity.length > 0 && (
                <>
                  <h3 className="mb-1 mt-4 text-sm font-semibold">Si une source s&apos;arrête</h3>
                  <ul className="text-sm text-text-2">
                    {shown.sensitivity.map((s) => <li key={s.id}>Sans {s.label} : {pct(s.probabilityWithout)}</li>)}
                  </ul>
                </>
              )}
              <p className="mt-3 text-xs text-text-3">Prévisions informatives, sans engagement des vendeurs. La plateforme ne voit que les dépôts faits chez nous.</p>
            </Card>
            <Card>
              <h2 className="mb-2 font-display text-lg font-semibold">Calendrier des prochains dépôts</h2>
              <ul className="flex flex-col gap-2 text-sm">
                {c.sources.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                    <span>
                      <Link href={`/app/acheter/sources/${s.id}`} className="font-medium underline">{s.label}</Link>
                      <span className="text-text-2"> — {s.sellerName}{s.distanceKm != null ? `, ${s.distanceKm} km` : ""}</span>
                      <br />
                      <span className="text-text-2">{s.insufficient ? "Données insuffisantes" : s.nextWindow ? `Prochain dépôt ${s.nextWindow}` : s.category}</span>
                      {s.demo && <Badge className="ml-2">démo</Badge>}
                    </span>
                    <form action={linkFlowAction}>
                      <input type="hidden" name="need_id" value={id} /><input type="hidden" name="flow_id" value={s.id} /><input type="hidden" name="on" value="0" />
                      <Button variant="ghost" aria-label={`Retirer ${s.label}`}>Retirer</Button>
                    </form>
                  </li>
                ))}
              </ul>
              {c.excluded.length > 0 && <p className="mt-2 text-xs text-text-2">Non comptées (données insuffisantes) : {c.excluded.join(", ")}.</p>}
            </Card>
          </div>

          <Card>
            <h2 className="mb-2 font-display text-lg font-semibold">Et si… ? (scénario)</h2>
            {scenarioError && <p className="mb-2 text-sm text-danger">{scenarioError}</p>}
            <form method="get" className="grid gap-3 sm:grid-cols-4">
              <label className="flex flex-col gap-1 text-sm">Une source s&apos;arrête
                <Select name="retirer" defaultValue={sp.retirer ?? ""}>
                  <option value="">Aucune</option>
                  {c.sources.map((s) => <option key={s.id} value={s.id}>{s.label}</option>)}
                </Select>
              </label>
              <label className="flex flex-col gap-1 text-sm">Besoin multiplié par
                <Input name="facteur" type="number" step="0.1" min={0.1} max={5} defaultValue={sp.facteur ?? ""} placeholder="1,0" />
              </label>
              <label className="flex flex-col gap-1 text-sm">Part captable (%)
                <Input name="part" type="number" min={5} max={100} defaultValue={sp.part ?? ""} placeholder={String(Math.round(c.capturable.share * 100))} />
              </label>
              <label className="flex flex-col gap-1 text-sm">Ajouter une source
                <Select name="ajouter" defaultValue={sp.ajouter ?? ""}>
                  <option value="">Aucune</option>
                  {d.candidates.map((f) => <option key={f.id} value={f.id}>{f.label}</option>)}
                </Select>
              </label>
              <div className="sm:col-span-4"><Button variant="secondary">Simuler</Button></div>
            </form>
          </Card>
        </>
      )}

      <Card>
        <h2 className="mb-2 font-display text-lg font-semibold">Sources compatibles à moins de {need.radius_km} km</h2>
        {d.candidates.length === 0 && <p className="text-sm text-text-2">Aucune autre source compatible pour l&apos;instant. Vous serez alerté à l&apos;arrivée d&apos;une nouvelle source.</p>}
        <ul className="flex flex-col gap-2 text-sm">
          {d.candidates.map((f) => (
            <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
              <span>
                <Link href={`/app/acheter/sources/${f.id}`} className="font-medium underline">{f.label}</Link>
                <span className="text-text-2"> — {f.sellerName}, {f.distanceKm} km — {f.view.category}{f.view.volume ? `, ${f.view.volume}` : ""}</span>
                {f.verdict === "a_verifier" && <Badge tone="warning" className="ml-2">fiche à vérifier</Badge>}
                {f.demo && <Badge className="ml-2">démo</Badge>}
              </span>
              <form action={linkFlowAction}>
                <input type="hidden" name="need_id" value={id} /><input type="hidden" name="flow_id" value={f.id} /><input type="hidden" name="on" value="1" />
                <Button variant="secondary">Rattacher</Button>
              </form>
            </li>
          ))}
        </ul>
      </Card>
      <p className="text-xs text-text-3">Calcul du {new Date(c.computedAt).toLocaleString("fr-FR")}. <Link href="/aide/radar" className="underline">Comment est calculée cette couverture ?</Link></p>
    </div>
  );
}
