import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { getSellerFlow, sellerTips } from "@/server/flows";
import { Badge, Button, Card, Field, Flash, Input, PageHeader, Select } from "@/components/ui";
import { FlowChart } from "@/components/supply/charts";
import { CATEGORY_LABELS, PROFILE_LABELS } from "@/lib/forecast/stats";
import { VISIBILITY_LABELS, type Visibility } from "@/lib/forecast/privacy";
import { fmtQty } from "@/lib/forecast/coverage";
import { weight } from "@/lib/format";
import { updateFlowAction } from "@/app/actions/flows";
import { ForecastLocked } from "@/components/supply/forecast-locked";

export const metadata = { title: "Source régulière" };

const DAYS: [number, string][] = [[1, "Lun."], [2, "Mar."], [3, "Mer."], [4, "Jeu."], [5, "Ven."], [6, "Sam."], [0, "Dim."]];

/** Détail d'un flux pour son vendeur : ses propres données, le score détaillé, et ce que voient les acheteurs. */
export default async function Page({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { id } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const d = await getSellerFlow(ctx.org.id, id);
  if (!d) notFound();
  const { flow, forecast: fc, buyerView } = d;
  const history = d.observations.slice(-26).map((o) => ({ week: o.week, qty_kg: o.qty_kg }));
  const tips = sellerTips(fc, flow);
  const scheduled = d.lots.filter((l) => l.available_from && new Date(l.available_from).getTime() > new Date(fc?.computed_at ?? 0).getTime());
  return (
    <div className="flex flex-col gap-6">
      <PageHeader eyebrow={<Link href="/app/vendre/flux" className="underline">Mes sources régulières</Link>} title={flow.label} subtitle={fc ? `${CATEGORY_LABELS[fc.category ?? "insuffisant"]}${fc.regularity_score != null ? ` — fiabilité ${fc.regularity_score}/100` : ""}${fc.profile && fc.profile !== "inconnu" ? ` — ${PROFILE_LABELS[fc.profile]}` : ""}` : "Calcul en attente"} />
      <Flash sp={sp} />
      {flow.demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : historique synthétique.</p>}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
        <Card className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Dépôts et prévision</h2>
          {history.length || fc?.weekly.length ? <FlowChart history={history} forecast={fc?.weekly ?? []} /> : <p className="text-sm text-text-2">Aucun dépôt encore.</p>}
          {d.forecastLocked && <ForecastLocked compact canChange={ctx.role === "owner"} title="Votre prochain dépôt probable" />}
          {fc?.insufficient && <p className="text-sm text-text-2">Données insuffisantes pour une prévision : encore quelques dépôts.</p>}
          {fc?.next_deposit && <p className="text-sm">Prochain dépôt attendu vers le <strong>{new Date(fc.next_deposit.expected).toLocaleDateString("fr-FR")}</strong> (entre le {new Date(fc.next_deposit.from).toLocaleDateString("fr-FR")} et le {new Date(fc.next_deposit.to).toLocaleDateString("fr-FR")}).</p>}
          {fc && fc.anomalies.length > 0 && <ul className="text-sm text-warning">{fc.anomalies.map((a) => <li key={a.kind}>{a.message}</li>)}</ul>}
          <p className="text-xs text-text-3">Méthode : {fc?.level === "ml" ? `modèle ML ${fc.model_version}` : "statistiques (niveau 0)"} — {d.followers} acheteur(s) suivent cette source, {d.linkedNeeds} besoin(s) la comptent.</p>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Ce que voient les acheteurs</h2>
          <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
            {([["Fiabilité de la source", buyerView.category], ["Profil", buyerView.profile], ["Volume", buyerView.volume], ["Prochain dépôt", buyerView.nextWindow], ["Tendance", buyerView.trend], ["Conformité", buyerView.conformity]] as [string, string | undefined][])
              .filter(([, v]) => v)
              .map(([k, v]) => <div key={k} className="contents"><dt className="text-text-2">{k}</dt><dd>{v}</dd></div>)}
          </dl>
          <p className="mt-2 text-xs text-text-2">Jamais votre historique détaillé ni vos volumes exacts.</p>
        </Card>
      </div>

      {fc && fc.factors && fc.factors.length > 0 && (
        <Card>
          <h2 className="mb-2 font-semibold">Détail de la fiabilité</h2>
          <ul className="grid gap-2 text-sm sm:grid-cols-2">
            {fc.factors.map((f) => (
              <li key={f.key}><strong>{f.label}</strong> : {Math.round(f.value * f.weight)} / {f.weight} — <span className="text-text-2">{f.explain}</span></li>
            ))}
          </ul>
          <p className="mt-2 text-xs"><Link href="/aide/radar" className="underline">Comment est calculée la fiabilité ?</Link></p>
        </Card>
      )}

      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-semibold">Déclarer le rythme et la visibilité</h2>
          <form action={updateFlowAction} className="flex flex-col gap-3">
            <input type="hidden" name="id" value={flow.id} />
            <input type="hidden" name="declare" value="1" />
            <Field label="Nom de la source" htmlFor="f-label"><Input id="f-label" name="label" defaultValue={flow.label} maxLength={120} /></Field>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Rythme habituel" htmlFor="f-freq">
                <Select id="f-freq" name="frequency" defaultValue={flow.declared?.frequency ?? ""}>
                  <option value="">Non déclaré</option>
                  <option value="hebdomadaire">Chaque semaine</option>
                  <option value="bimensuel">Toutes les deux semaines</option>
                  <option value="mensuel">Chaque mois</option>
                  <option value="trimestriel">Chaque trimestre</option>
                </Select>
              </Field>
              <Field label="Volume habituel par dépôt (kg)" htmlFor="f-vol"><Input id="f-vol" name="volume_kg" type="number" min={1} step="any" defaultValue={flow.declared?.volume_kg ?? ""} /></Field>
            </div>
            <fieldset>
              <legend className="mb-1 text-sm font-semibold">Jours habituels</legend>
              <div className="flex flex-wrap gap-3">
                {DAYS.map(([v, l]) => <label key={v} className="inline-flex items-center gap-1 text-sm"><input type="checkbox" name="weekdays" value={v} defaultChecked={flow.declared?.weekdays?.includes(v)} />{l}</label>)}
              </div>
            </fieldset>
            <Field label="Visibilité pour les acheteurs" htmlFor="f-vis">
              <Select id="f-vis" name="visibility" defaultValue={flow.visibility}>
                {(Object.keys(VISIBILITY_LABELS) as Visibility[]).map((v) => <option key={v} value={v}>{VISIBILITY_LABELS[v]}</option>)}
              </Select>
            </Field>
            <p className="text-xs text-text-2">Déclaration indicative, sans engagement : elle sert à comparer votre rythme réel à votre rythme annoncé.</p>
            <div className="flex flex-wrap gap-2">
              <Button>Enregistrer</Button>
            </div>
          </form>
          <form action={updateFlowAction} className="mt-3 flex gap-2">
            <input type="hidden" name="id" value={flow.id} />
            <input type="hidden" name="status" value={flow.status === "actif" ? "pause" : "actif"} />
            <Button variant="secondary">{flow.status === "actif" ? "Mettre en pause" : "Réactiver"}</Button>
          </form>
          <form action={updateFlowAction} className="mt-2">
            <input type="hidden" name="id" value={flow.id} />
            <input type="hidden" name="status" value="archive" />
            <Button variant="ghost">Archiver cette source</Button>
          </form>
        </Card>
        <Card>
          <h2 className="mb-2 font-semibold">Conseils</h2>
          <ul className="flex list-disc flex-col gap-1 pl-5 text-sm">{tips.map((t) => <li key={t}>{t}</li>)}</ul>
          {scheduled.length > 0 && (
            <>
              <h3 className="mb-1 mt-4 text-sm font-semibold">Dépôts programmés</h3>
              <ul className="text-sm">{scheduled.map((l) => <li key={l.id}>{l.reference} — disponible le {new Date(l.available_from!).toLocaleDateString("fr-FR")}</li>)}</ul>
            </>
          )}
          {fc?.reliability?.stats?.monthlyP50Kg != null && !fc.insufficient && <p className="mt-3 text-sm">Volume mensuel estimé : environ {fmtQty(fc.reliability.stats.monthlyP50Kg)}.</p>}
        </Card>
      </div>

      <Card>
        <h2 className="mb-2 font-semibold">Lots de cette source</h2>
        {d.lots.length === 0 ? <p className="text-sm text-text-2">{flow.demo ? "Source de démonstration : historique généré, sans lots réels." : "Aucun lot."}</p> : (
          <ul className="flex flex-col gap-1 text-sm">
            {d.lots.map((l) => (
              <li key={l.id}><Link href={`/app/vendre/lots/${l.id}`} className="underline">{l.reference}</Link> — {l.title} — {weight(l.estimated_weight_kg)} <Badge>{l.status}</Badge> {!l.confirmed && <Badge tone="warning">rattachement à confirmer</Badge>}</li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}
