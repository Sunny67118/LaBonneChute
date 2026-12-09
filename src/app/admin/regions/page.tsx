import { getDb } from "@/server/db";
import { Badge, Button, Card, Field, Flash, Input, PageHeader, Select, Table } from "@/components/ui";
import { eur } from "@/lib/format";
import { regionAction } from "@/app/actions/admin";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const regions = await db.query<{ id: string; name: string; radius_km: number; is_open: boolean; center_lat: number; center_lng: number; orgs: number }>("select r.*, (select count(*)::int from organizations o where o.region_id = r.id) orgs from regions r order by created_at");
  const carriers = await db.query<{ name: string; region: string; price_per_km_cents: number; base_price_cents: number; provider: string }>("select c.*, r.name region from partner_carriers c left join regions r on r.id = c.region_id");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Régions" subtitle="Déploiement région par région : ouvrir une région = créer une entrée." />
      <Flash sp={sp} />
      <Table head={["Région", "Centre", "Rayon", "Organisations", "État"]} rows={regions.map((r) => [r.name, `${r.center_lat.toFixed(2)}, ${r.center_lng.toFixed(2)}`, `${r.radius_km} km`, r.orgs, <Badge key="b" tone={r.is_open ? "green" : "neutral"}>{r.is_open ? "ouverte" : "fermée"}</Badge>])} />
      <Card>
        <h2 className="mb-3 font-bold">Ouvrir une région</h2>
        <form action={regionAction} className="grid gap-3 sm:grid-cols-4 sm:items-end">
          <Field label="Nom" htmlFor="rn"><Input id="rn" name="name" required placeholder="Lorraine" /></Field>
          <Field label="Ville centre" htmlFor="rc"><Input id="rc" name="center" placeholder="Nancy" /></Field>
          <Field label="Rayon (km)" htmlFor="rr"><Input id="rr" name="radius_km" type="number" defaultValue={80} /></Field>
          <Button variant="green">Ouvrir</Button>
        </form>
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Transporteurs partenaires</h2>
        <Table head={["Nom", "Région", "Forfait", "€/km", "Fournisseur"]} rows={carriers.map((c) => [c.name, c.region, eur(c.base_price_cents), eur(c.price_per_km_cents), c.provider])} />
        <form action={regionAction} className="mt-3 grid gap-3 sm:grid-cols-5 sm:items-end">
          <input type="hidden" name="kind" value="carrier" />
          <Field label="Nom" htmlFor="cn"><Input id="cn" name="name" required /></Field>
          <Field label="Région" htmlFor="cr"><Select id="cr" name="region_id">{regions.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}</Select></Field>
          <Field label="Forfait (€)" htmlFor="cb"><Input id="cb" name="base_eur" type="number" step="0.01" defaultValue={39} /></Field>
          <Field label="€/km" htmlFor="ck"><Input id="ck" name="per_km_eur" type="number" step="0.01" defaultValue={1.4} /></Field>
          <Button variant="secondary">Ajouter</Button>
        </form>
      </Card>
    </div>
  );
}
