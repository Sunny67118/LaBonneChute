import Link from "next/link";
import { getDb } from "@/server/db";
import { findEligibleBuyers, type LotRow } from "@/server/lots";
import { Badge, Button, Card, EmptyState, Flash, Input, PageHeader, Select } from "@/components/ui";
import { dateFr, eur, materialLabel, num, weight } from "@/lib/format";
import { matchingContactAction } from "../../actions/admin";

/** Matching assisté (phase pilote) : lots publiés sans acheteur, acheteurs ciblables, journal des contacts. */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const lots = await db.query<LotRow & { seller: string; contacts: number }>(
    `select l.*, o.name seller, (select count(*)::int from matching_contacts m where m.lot_id = l.id) contacts from lots l join organizations o on o.id = l.seller_org_id
     where l.status = 'publie' and not exists (select 1 from transactions t where t.lot_id = l.id and t.status <> 'annule') order by l.published_at asc limit 30`,
  );
  const enriched = await Promise.all(
    lots.map(async (l) => {
      const alerts = await findEligibleBuyers(l);
      // Acheteurs potentiels hors alertes : profils acheteurs à moins de 80 km, ayant déjà acheté cette matière
      const others = await db.query<{ id: string; name: string; d: number; bought: number }>(
        `select o.id, o.name, distance_km(o.lat, o.lng, $1, $2) d,
           (select count(*)::int from transactions t join lots x on x.id = t.lot_id where t.buyer_org_id = o.id and x.material = $3) bought
         from organizations o where o.can_buy and o.status = 'active' and o.id <> $4 and o.lat is not null and distance_km(o.lat, o.lng, $1, $2) <= 80
         order by bought desc, d asc limit 5`,
        [l.lat, l.lng, l.material, l.seller_org_id],
      );
      const log = await db.query<{ channel: string; note: string | null; created_at: string; buyer: string | null }>("select m.channel, m.note, m.created_at, o.name buyer from matching_contacts m left join organizations o on o.id = m.buyer_org_id where m.lot_id = $1 order by m.created_at desc", [l.id]);
      return { l, alerts, others, log };
    }),
  );
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Matching assisté" subtitle="Lots publiés sans acheteur (les plus anciens d'abord). Notifiez ou appelez des acheteurs ciblés ; chaque contact est journalisé." />
      <Flash sp={sp} />
      {enriched.length === 0 && <EmptyState title="Tous les lots ont trouvé preneur 🎉" />}
      {enriched.map(({ l, alerts, others, log }) => (
        <Card key={l.id}>
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/catalogue/${l.id}`} className="font-bold underline">{l.title}</Link>
            <Badge>{materialLabel(l.material)}</Badge><Badge tone="orange">publié le {dateFr(l.published_at)}</Badge>{l.contacts > 0 && <Badge tone="green">{l.contacts} contact(s)</Badge>}
          </div>
          <p className="text-sm text-muted">{l.seller} — {weight(l.estimated_weight_kg)} — {eur(l.total_price_cents, { decimals: false })} ({eur(l.price_per_t_cents, { decimals: false })}/t)</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div>
              <p className="text-sm font-semibold">Alertes correspondantes ({alerts.length})</p>
              <ul className="text-sm">{alerts.map((b) => <li key={b.organization_id}>{b.name} — {num(b.distance_km, 0)} km — score {b.score}</li>)}{alerts.length === 0 && <li className="text-muted">Aucune alerte dans le rayon.</li>}</ul>
              <p className="mt-2 text-sm font-semibold">Autres acheteurs proches (≤ 80 km)</p>
              <ul className="text-sm">{others.map((o) => <li key={o.id}>{o.name} — {num(o.d, 0)} km{o.bought > 0 && ` — ${o.bought} achat(s) de cette matière`}</li>)}</ul>
            </div>
            <form action={matchingContactAction} className="flex flex-col gap-2">
              <input type="hidden" name="lot_id" value={l.id} />
              <label className="text-sm font-semibold" htmlFor={`b-${l.id}`}>Contacter</label>
              <Select id={`b-${l.id}`} name="buyer_org_id">
                <option value="">— (note interne) —</option>
                {[...alerts.map((a) => ({ id: a.organization_id, name: a.name })), ...others.filter((o) => !alerts.some((a) => a.organization_id === o.id))].map((o) => <option key={o.id} value={o.id}>{o.name}</option>)}
              </Select>
              <Select name="channel" aria-label="Canal"><option value="notification">Notification + e-mail</option><option value="telephone">Appel téléphonique</option><option value="visite">Visite</option></Select>
              <Input name="note" placeholder="Note (ex. rappeler jeudi)" aria-label="Note" />
              <Button variant="secondary">Enregistrer le contact</Button>
              {log.length > 0 && <ul className="text-xs text-muted">{log.map((c, i) => <li key={i}>{dateFr(c.created_at, true)} — {c.channel} {c.buyer && `→ ${c.buyer}`} {c.note && `: ${c.note}`}</li>)}</ul>}
            </form>
          </div>
        </Card>
      ))}
    </div>
  );
}
