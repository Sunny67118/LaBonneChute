import Link from "next/link";
import { notFound } from "next/navigation";
import { requireOrg } from "@/server/auth";
import { buyerSource } from "@/server/flows";
import { Badge, Button, Card, Flash, PageHeader } from "@/components/ui";
import { materialLabel, weight } from "@/lib/format";
import { followFlowAction } from "@/app/actions/flows";
import { ForecastLocked } from "@/components/supply/forecast-locked";

export const metadata = { title: "Source récurrente" };

/** Fiche d'une source pour un acheteur : uniquement des agrégats autorisés par le vendeur (L5). */
export default async function Page({ params, searchParams }: { params: Promise<{ flowId: string }>; searchParams: Promise<Record<string, string | undefined>> }) {
  const { flowId } = await params;
  const sp = await searchParams;
  const ctx = await requireOrg();
  const s = await buyerSource(flowId, ctx.org.id);
  if (!s) notFound();
  const v = s.view;
  const rows: [string, string | undefined][] = [
    ["Fiabilité de la source", v.category],
    ["Profil", v.profile],
    ["Dépôts passés", v.deposits],
    ["Volume habituel", v.volume],
    ["Prochain dépôt attendu", v.nextWindow],
    ["Tendance", v.trend],
    ["Fiche technique", v.specStability],
    ["Conformité", v.conformity],
    ["Historique de ventes", v.transactions],
    ["Méthode", v.level],
  ];
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader
        eyebrow="Source récurrente"
        title={s.label}
        subtitle={`${materialLabel(s.material)} — ${s.sellerName}${s.city ? `, ${s.city}` : ""}${s.distanceKm != null ? ` (${s.distanceKm} km)` : ""}`}
        actions={
          <form action={followFlowAction}>
            <input type="hidden" name="flow_id" value={s.id} />
            <input type="hidden" name="on" value={s.following ? "0" : "1"} />
            <Button variant={s.following ? "secondary" : "primary"}>{s.following ? "Ne plus suivre" : "Suivre cette source"}</Button>
          </form>
        }
      />
      <Flash sp={sp} />
      {s.demo && <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2 text-sm"><strong>Données de démonstration</strong> : historique synthétique, pas une source réelle.</p>}
      <Card>
        <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
          {rows.filter(([, val]) => val).map(([k, val]) => (
            <div key={k} className="contents">
              <dt className="text-text-2">{k}</dt>
              <dd className="font-medium">{val}</dd>
            </div>
          ))}
        </dl>
        <ul className="mt-3 flex flex-col gap-1 text-xs text-text-2">
          {v.notes.map((n) => <li key={n}>{n}</li>)}
        </ul>
        <p className="mt-3 text-sm"><Link href="/aide/radar" className="underline">Comment est calculée la fiabilité ?</Link></p>
      </Card>
      {v.forecastLocked && <ForecastLocked compact canChange={ctx.role === "owner"} title="Prochain dépôt et volumes prévus" />}
      <Card>
        <h2 className="mb-2 font-semibold">Lots en ligne de cette source</h2>
        {s.lots.length === 0 ? <p className="text-sm text-text-2">Aucun lot en ligne en ce moment. Suivez la source pour être prévenu.</p> : (
          <ul className="flex flex-col gap-1 text-sm">
            {s.lots.map((l) => <li key={l.id}><Link href={`/app/acheter/catalogue/${l.id}`} className="underline">{l.title}</Link> <Badge>{weight(l.estimated_weight_kg)}</Badge></li>)}
          </ul>
        )}
      </Card>
    </div>
  );
}
