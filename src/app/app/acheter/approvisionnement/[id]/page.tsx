import Link from "next/link";
import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { needDetail, scenarioCoverage, type SafeCoverage } from "@/server/supply";
import { listRequirements } from "@/server/requirements";
import { getNumber } from "@/server/settings";
import { Badge, Button, Card, Flash, Input, PageHeader, Select } from "@/components/ui";
import { NeedForm } from "@/components/supply/need-form";
import { CoverageChart, SharesDonut } from "@/components/supply/charts";
import { Verdict, verdictLevel, verdictSentence } from "@/components/supply/verdict";
import { AskChuti } from "@/components/chuti/ask-chuti";
import { NextActions, nextActions } from "@/components/supply/next-actions";
import { ViewToggle } from "@/components/supply/view-toggle";
import { MoreActions } from "@/components/supply/more-actions";
import { GuidedTour, RestartTour } from "@/components/supply/guided-tour";
import { Hint } from "@/components/supply/hint";
import { fmtQty } from "@/lib/forecast/coverage";
import { materialLabel } from "@/lib/format";
import { APPRO_VIEW_COOKIE, parseApproView } from "@/lib/appro-view";
import { linkFlowAction, needOpAction, saveNeedAction } from "@/app/actions/flows";
import { canForecast } from "@/server/forecast-access";
import { ForecastLocked } from "@/components/supply/forecast-locked";

export const metadata = { title: "Mon besoin" };

const pct = (x: number) => `${Math.round(x * 100)} %`;

const TOUR = [
  { selector: "#verdict", title: "Le verdict", text: "En une phrase : votre besoin sera-t-il couvert sur les 12 prochaines semaines ? Vert, orange ou rouge." },
  { selector: "#que-faire", title: "Que faire maintenant ?", text: "Une à trois actions concrètes, la plus utile en premier." },
  { selector: "#couverture", title: "La couverture semaine par semaine", text: "Ce que vos sources devraient fournir, du cas prudent au cas favorable, face à votre besoin (ligne rouge)." },
  { selector: "#mes-sources", title: "Vos sources régulières", text: "Les vendeurs sur lesquels vous comptez, avec leur prochain dépôt probable. Ajoutez-en une en un clic." },
];

/**
 * Mon besoin (N3) : 5 blocs au plus — en-tête ; verdict + « Que faire maintenant ? » ; 3 cartes (couverture, mes sources,
 * sources compatibles) ; détail replié (dépendance, scénarios) ; pied de page. Un seul bouton principal : la 1re action.
 */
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
  const [target, mode] = [await getNumber("coverage_target_probability"), parseApproView((await cookies()).get(APPRO_VIEW_COOKIE)?.value)];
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
  const hasSources = c.sources.length > 0;
  const level = verdictLevel(shown.probability, target, hasSources);
  const sentence = verdictSentence(level, { probability: shown.probability, qtyKg: Number(need.qty_kg_per_period), periodWeeks: need.period_weeks, horizon: shown.horizon, shortfallKg: shown.shortfallP90 > 0 ? shown.shortfallP90 : undefined });
  const actions = nextActions({ recommendations: shown.recommendations, hasSources, candidates: d.candidates.length, material: need.material });
  const reqs = sp.modifier ? await listRequirements(ctx.org.id) : [];
  const capLabel = { saisie: "saisie par vous", historique: "estimée d'après vos achats", defaut: "valeur prudente par défaut (à valider)" }[c.capturable.source];
  const candidates = mode === "simple" ? d.candidates.slice(0, 3) : d.candidates;
  const back = `/app/acheter/approvisionnement/${id}`;

  return (
    <div className="flex flex-col gap-6" data-screen="besoin">
      {/* 1. En-tête : actions secondaires repliées */}
      <PageHeader
        eyebrow={<Link href="/app/acheter/approvisionnement" className="underline">Mon approvisionnement</Link>}
        title={need.name}
        subtitle={`${materialLabel(need.material)} — ${fmtQty(Number(need.qty_kg_per_period))} toutes les ${need.period_weeks} semaine${need.period_weeks > 1 ? "s" : ""}, à moins de ${need.radius_km} km`}
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ViewToggle mode={mode} back={back} />
            <MoreActions>
              <Link href="?modifier=1">Modifier le besoin</Link>
              <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="recompute" /><Button variant="ghost">Recalculer</Button></form>
              <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="toggle" /><Button variant="ghost">{need.active ? "Mettre en pause" : "Réactiver"}</Button></form>
              <form action={needOpAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value="delete" /><Button variant="ghost">Supprimer</Button></form>
            </MoreActions>
          </div>
        }
      />
      <Flash sp={sp} />
      {sp.modifier && (
        <Card>
          <h2 className="mb-3 font-display text-lg font-semibold">Modifier le besoin</h2>
          <NeedForm need={need} requirements={reqs} action={saveNeedAction} />
        </Card>
      )}

      {/* 2. Verdict + que faire maintenant */}
      <Card className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="flex flex-col gap-3" data-agent-anchor="appro-verdict">
          <Verdict level={level} sentence={sentence} demo={c.demo} />
          <AskChuti question="Expliquez-moi ce résultat" topic="Verdict d'approvisionnement" step="verdict" label="Expliquez-moi ce résultat" className="self-start" />
          {scenario && (
            <p className="rounded-xl border border-info/40 bg-info/10 px-3 py-2 text-sm">
              <strong>Scénario simulé</strong> (non enregistré) : {pct(scenario.probability)} contre {pct(c.probability)} aujourd&apos;hui. <Link href="?" className="underline">Revenir à la situation actuelle</Link>
            </p>
          )}
          {scenarioError && <p className="text-sm text-danger">{scenarioError}</p>}
          <p className="text-xs text-text-3">Prévision informative, sans engagement des vendeurs<Hint slug="prevision" />. Couverture<Hint slug="couverture" /> calculée à {100 - need.tolerance_pct} % près.</p>
        </div>
        <NextActions actions={actions} />
      </Card>

      {/* 3. Trois cartes au plus */}
      <div className="grid gap-4 lg:grid-cols-3">
        {hasSources && (
          <Card id="couverture" className="flex flex-col gap-3 lg:col-span-3">
            <h2 className="font-display text-lg font-semibold">
              Ce que vos sources devraient fournir
              <Hint slug="cas-prudent" /> <Hint slug="cas-probable" /> <Hint slug="cas-favorable" />
            </h2>
            <CoverageChart weeks={shown.weeks} stack={shown.stack} total={shown.total} needCum={shown.needCum} />
          </Card>
        )}
        <Card id="mes-sources" className={hasSources ? "lg:col-span-2" : "lg:col-span-3"}>
          <h2 className="mb-2 font-display text-lg font-semibold">Mes sources régulières<Hint slug="source-reguliere" /></h2>
          {!hasSources && <p className="text-sm text-text-2">Aucune source pour l&apos;instant. Choisissez-en une parmi les sources compatibles : le verdict apparaît aussitôt.</p>}
          <ul className="flex flex-col gap-2 text-sm">
            {c.sources.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                <span>
                  <Link href={`/app/acheter/sources/${s.id}`} className="font-medium underline">{s.label}</Link>
                  <span className="text-text-2"> — {s.sellerName}{s.distanceKm != null ? `, ${s.distanceKm} km` : ""}</span>
                  <br />
                  <span className="text-text-2">{s.insufficient ? "Pas encore assez de dépôts pour une prévision" : s.nextWindow ? `Prochain dépôt probable ${s.nextWindow}` : s.category}</span>
                  {s.demo && <Badge className="ml-2">démo</Badge>}
                </span>
                <form action={linkFlowAction}>
                  <input type="hidden" name="need_id" value={id} /><input type="hidden" name="flow_id" value={s.id} /><input type="hidden" name="on" value="0" />
                  <Button variant="ghost" aria-label={`Retirer ${s.label}`}>Retirer</Button>
                </form>
              </li>
            ))}
          </ul>
          {c.excluded.length > 0 && <p className="mt-2 text-xs text-text-2">Pas encore comptées (trop peu de dépôts) : {c.excluded.join(", ")}.</p>}
        </Card>
        <Card id="sources-compatibles" className={hasSources ? "" : "lg:col-span-3"}>
          <h2 className="mb-2 font-display text-lg font-semibold">Sources compatibles</h2>
          {d.candidates.length === 0 && <p className="text-sm text-text-2">Aucune autre source à moins de {need.radius_km} km pour l&apos;instant. Nous vous prévenons dès qu&apos;une nouvelle source apparaît.</p>}
          <ul className="flex flex-col gap-2 text-sm">
            {candidates.map((f) => (
              <li key={f.id} className="flex flex-wrap items-center justify-between gap-2 border-b border-line pb-2">
                <span className="min-w-0">
                  <Link href={`/app/acheter/sources/${f.id}`} className="font-medium underline">{f.label}</Link>
                  <span className="block text-text-2">{f.distanceKm} km — {f.view.category}</span>
                  {f.verdict === "a_verifier" && <Badge tone="warning">fiche à vérifier</Badge>}
                  {f.demo && <Badge className="ml-1">démo</Badge>}
                </span>
                <form action={linkFlowAction}>
                  <input type="hidden" name="need_id" value={id} /><input type="hidden" name="flow_id" value={f.id} /><input type="hidden" name="on" value="1" />
                  <Button variant="secondary">Ajouter</Button>
                </form>
              </li>
            ))}
          </ul>
          {mode === "simple" && d.candidates.length > 3 && <p className="mt-2 text-xs text-text-2">{d.candidates.length - 3} autre(s) en vue détaillée.</p>}
        </Card>
      </div>

      {/* 4. Détail replié (ouvert en vue détaillée) */}
      {hasSources && (
        <details open={mode === "detaille" || hasScenario} className="rounded-2xl border border-line bg-bg-1 p-4">
          <summary className="cursor-pointer font-display text-lg font-semibold">Voir le détail : dépendance, scénarios</summary>
          <div className="mt-4 grid gap-6 lg:grid-cols-2">
            <div>
              <h3 className="mb-2 font-semibold">Dépendance<Hint slug="dependance" /></h3>
              <SharesDonut shares={shown.shares} order={shown.stack.map((s) => s.id)} />
              {shown.sensitivity.length > 0 && (
                <>
                  <h4 className="mb-1 mt-4 text-sm font-semibold">Si une source s&apos;arrête</h4>
                  <ul className="text-sm text-text-2">{shown.sensitivity.map((s) => <li key={s.id}>Sans {s.label} : {pct(s.probabilityWithout)}</li>)}</ul>
                </>
              )}
              <p className="mt-3 text-xs text-text-2">Part captable<Hint slug="part-captable" /> : {pct(c.capturable.share)} ({capLabel}). Indice de concentration : {shown.hhi.toLocaleString("fr-FR")} (1 = une seule source). Les sources peu visibles sont regroupées dans « Autres sources ».</p>
            </div>
            <div>
              <h3 className="mb-2 font-semibold">Et si… ?</h3>
              <form method="get" className="grid gap-3 sm:grid-cols-2">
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
                <div className="sm:col-span-2"><Button variant="secondary">Simuler</Button></div>
              </form>
            </div>
          </div>
        </details>
      )}

      {/* 5. Pied de page */}
      <p className="text-xs text-text-3">
        Calcul du {new Date(c.computedAt).toLocaleString("fr-FR")}. <Link href="/aide/glossaire" className="underline">Glossaire</Link> · <Link href="/aide/radar" className="underline">Comment est calculé le verdict</Link> · <RestartTour id="besoin" />
      </p>
      <GuidedTour id="besoin" steps={hasSources ? TOUR : TOUR.filter((t) => t.selector !== "#couverture")} />
    </div>
  );
}
