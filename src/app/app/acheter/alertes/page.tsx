import { requireOrg } from "@/server/auth";
import { Trash2 } from "lucide-react";
import { getDb } from "@/server/db";
import { getNumber } from "@/server/settings";
import { Badge, Button, Card, EmptyState, Field, Flash, Input, PageHeader, Select } from "@/components/ui";
import { LotsMap } from "@/components/lots-map";
import { FORMS, MATERIALS, eur, materialLabel, weight } from "@/lib/format";
import { createAlertAction, toggleAlertAction } from "@/app/actions/misc";

export const metadata = { title: "Mes alertes" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const db = await getDb();
  const radius = await getNumber("match_radius_km");
  const alerts = await db.query<{ id: string; material: string; form: string | null; radius_km: number; min_kg: string | null; max_kg: string | null; max_price_per_t_cents: string | null; frequency: string; active: boolean; lat: number; lng: number }>(
    "select * from buyer_alerts where organization_id = $1 order by created_at desc",
    [ctx.org.id],
  );
  return (
    <div className="grid gap-6 lg:grid-cols-[1fr_1fr]">
      <div>
        <PageHeader eyebrow="Acheter" title="Mes alertes" subtitle="Matière + zone : vous êtes prévenu par e-mail et dans l'application." />
        <Flash sp={sp} />
        <Card>
          <form action={createAlertAction} className="grid gap-3 sm:grid-cols-2">
            <Field label="Matière" htmlFor="m"><Select id="m" name="material">{MATERIALS.map((m) => <option key={m.code} value={m.code}>{m.label}</option>)}</Select></Field>
            <Field label="Forme (facultatif)" htmlFor="f"><Select id="f" name="form"><option value="">Toutes</option>{FORMS.map((f) => <option key={f}>{f}</option>)}</Select></Field>
            <Field label="Rayon (km)" htmlFor="r"><Input id="r" name="radius_km" type="number" min={1} max={300} defaultValue={radius} /></Field>
            <Field label="Autour de" htmlFor="pl" hint="Vide = l'adresse de votre organisation"><Input id="pl" name="place" placeholder={ctx.org.city ?? "Ville ou adresse"} /></Field>
            <Field label="Quantité min (kg)" htmlFor="mi"><Input id="mi" name="min_kg" type="number" min={0} /></Field>
            <Field label="Quantité max (kg)" htmlFor="ma"><Input id="ma" name="max_kg" type="number" min={0} /></Field>
            <Field label="Prix max (€/t)" htmlFor="pm"><Input id="pm" name="max_price" type="number" min={0} /></Field>
            <Field label="Fréquence" htmlFor="fr"><Select id="fr" name="frequency"><option value="immediate">Immédiate</option><option value="daily">Résumé quotidien</option></Select></Field>
            <Button type="submit" variant="green" className="sm:col-span-2">Créer l&apos;alerte</Button>
          </form>
        </Card>
        <div className="mt-4 flex flex-col gap-2">
          {alerts.length === 0 && <EmptyState chuti="Comment créer une alerte ?" title="Aucune alerte">Créez votre première alerte pour recevoir les lots proches de chez vous.</EmptyState>}
          {alerts.map((a) => (
            <Card key={a.id} className="flex flex-wrap items-center justify-between gap-2 p-4">
              <div>
                <p className="font-semibold">{materialLabel(a.material)}{a.form && ` — ${a.form}`} <Badge tone={a.active ? "green" : "neutral"}>{a.active ? "active" : "en pause"}</Badge></p>
                <p className="text-sm text-muted">Rayon {a.radius_km} km — {a.frequency === "daily" ? "quotidienne" : "immédiate"}{a.min_kg && ` — ≥ ${weight(a.min_kg)}`}{a.max_kg && ` — ≤ ${weight(a.max_kg)}`}{a.max_price_per_t_cents && ` — ≤ ${eur(a.max_price_per_t_cents, { decimals: false })}/t`}</p>
              </div>
              <div className="flex gap-2">
                <form action={toggleAlertAction}><input type="hidden" name="id" value={a.id} /><Button variant="secondary">{a.active ? "Pause" : "Activer"}</Button></form>
                <form action={toggleAlertAction}><input type="hidden" name="id" value={a.id} /><input type="hidden" name="op" value="delete" /><Button variant="ghost" aria-label="Supprimer l'alerte"><Trash2 aria-hidden className="h-4 w-4" /></Button></form>
              </div>
            </Card>
          ))}
        </div>
      </div>
      <div className="lg:pt-20">
        {alerts.length > 0 && <LotsMap center={[alerts[0].lat, alerts[0].lng]} radiusKm={alerts[0].radius_km} points={alerts.map((a) => ({ id: a.id, lat: a.lat, lng: a.lng, label: materialLabel(a.material), color: "#1f8a4c" }))} />}
      </div>
    </div>
  );
}
