import Link from "next/link";
import { getCtx } from "@/server/auth";
import { searchCatalog } from "@/server/lots";
import { signedUrl } from "@/server/storage";
import { getNumber } from "@/server/settings";
import { Badge, Button, Card, EmptyState, Field, Input, PageHeader, Select } from "@/components/ui";
import { MaterialSwatch } from "@/components/status-badges";
import { LotsMap } from "@/components/lots-map";
import { CONDITIONS, FORMS, MATERIALS, conditionLabel, eur, materialLabel, num, weight } from "@/lib/format";

export const metadata = { title: "Catalogue" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await getCtx();
  const radius = await getNumber("match_radius_km");
  const origin = ctx?.org?.lat != null && ctx.org.lng != null ? { lat: ctx.org.lat, lng: ctx.org.lng } : null;
  const maxDist = sp.distance === "tout" ? undefined : Number(sp.distance ?? (origin ? radius : 0)) || undefined;
  const lots = await searchCatalog(
    origin,
    {
      material: sp.matiere || undefined,
      form: sp.forme || undefined,
      condition: sp.etat || undefined,
      minKg: sp.min ? Number(sp.min) : undefined,
      maxKg: sp.max ? Number(sp.max) : undefined,
      maxPricePerT: sp.prix ? Number(sp.prix) : undefined,
      maxDistanceKm: maxDist,
      q: sp.q || undefined,
    },
    ctx?.org?.id,
  );
  const view = sp.vue === "carte" ? "carte" : "liste";
  const qs = (v: string) => {
    const p = new URLSearchParams(Object.entries(sp).filter(([, x]) => x) as [string, string][]);
    p.set("vue", v);
    return `?${p}`;
  };
  return (
    <div>
      <PageHeader
        title="Catalogue des lots"
        subtitle={origin ? `Autour de ${ctx!.org!.city ?? "chez vous"} — rayon ${maxDist ? `${maxDist} km` : "illimité"}` : "Connectez-vous pour voir les distances depuis votre atelier."}
        actions={<div className="flex gap-1"><Link href={qs("liste")} className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === "liste" ? "bg-steel text-white" : "border border-border"}`}>Liste</Link><Link href={qs("carte")} className={`rounded-lg px-3 py-2 text-sm font-semibold ${view === "carte" ? "bg-steel text-white" : "border border-border"}`}>Carte</Link></div>}
      />
      <Card className="mb-4">
        <form className="grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-8" role="search">
          <input type="hidden" name="vue" value={view} />
          <div className="col-span-2"><Field label="Recherche" htmlFor="q"><Input id="q" name="q" defaultValue={sp.q} placeholder="profilé S235, chêne…" /></Field></div>
          <Field label="Matière" htmlFor="m"><Select id="m" name="matiere" defaultValue={sp.matiere ?? ""}><option value="">Toutes</option>{MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</Select></Field>
          <Field label="Forme" htmlFor="f"><Select id="f" name="forme" defaultValue={sp.forme ?? ""}><option value="">Toutes</option>{FORMS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
          <Field label="État" htmlFor="e"><Select id="e" name="etat" defaultValue={sp.etat ?? ""}><option value="">Tous</option>{CONDITIONS.map((c) => <option key={c.code} value={c.code}>{c.label}</option>)}</Select></Field>
          <Field label="Prix max €/t" htmlFor="p"><Input id="p" name="prix" type="number" defaultValue={sp.prix} /></Field>
          <Field label="Distance" htmlFor="d"><Select id="d" name="distance" defaultValue={sp.distance ?? String(radius)}><option value="10">10 km</option><option value="25">25 km</option><option value={String(radius)}>{radius} km</option><option value="100">100 km</option><option value="tout">Toute la région</option></Select></Field>
          <div className="flex items-end"><Button type="submit" variant="green" className="w-full">Filtrer</Button></div>
        </form>
      </Card>
      {lots.length === 0 ? (
        <EmptyState title="Aucun lot ne correspond" action={ctx?.org?.can_buy ? <Link className="font-semibold text-orange underline" href="/app/acheter/alertes">Créer une alerte pour être prévenu</Link> : undefined}>
          Élargissez la distance ou les filtres. Une alerte vous préviendra dès qu&apos;un lot correspondant sera publié.
        </EmptyState>
      ) : view === "carte" ? (
        <LotsMap center={origin ? [origin.lat, origin.lng] : undefined} radiusKm={maxDist} points={lots.filter((l) => l.lat != null).map((l) => ({ id: l.id, lat: l.lat!, lng: l.lng!, label: `${l.title} — ${eur(l.total_price_cents, { decimals: false })}`, href: `/catalogue/${l.id}` }))} />
      ) : (
        <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {lots.map((l) => (
            <li key={l.id}>
              <Link href={`/catalogue/${l.id}`} className="block h-full rounded-xl border border-border bg-surface shadow-sm transition hover:border-orange">
                {l.photo ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={signedUrl(l.photo)} alt="" className="h-40 w-full rounded-t-xl object-cover" />
                ) : (
                  <div className="flex h-24 items-center justify-center gap-2 rounded-t-xl bg-background text-sm text-muted"><MaterialSwatch material={l.material} />{materialLabel(l.material)}</div>
                )}
                <div className="p-4">
                  <p className="font-semibold">{l.title}</p>
                  <p className="mt-1 text-sm text-muted">{conditionLabel(l.condition)} — {weight(l.estimated_weight_kg)}</p>
                  <div className="mt-2 flex items-center justify-between">
                    <span className="text-lg font-bold">{eur(l.total_price_cents, { decimals: false })}</span>
                    <span className="text-sm text-muted">{eur(l.price_per_t_cents, { decimals: false })}/t</span>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {l.distance_km != null && <Badge tone="green">📍 {num(l.distance_km, 0)} km</Badge>}
                    {l.seller_verified && <Badge>✓ Vendeur vérifié</Badge>}
                    {l.rating && <Badge>★ {num(l.rating, 1)}</Badge>}
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
