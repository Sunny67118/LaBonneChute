import { getDb } from "@/server/db";
import { impactLines } from "@/server/impact-service";
import { getSettings } from "@/server/settings";
import { Card, PageHeader, Stat, Table } from "@/components/ui";
import { LotsMap } from "@/components/lots-map";
import { eur, materialLabel, num } from "@/lib/format";

export const metadata = { title: "Admin — KPI" };

export default async function Page() {
  const db = await getDb();
  const s = await getSettings();
  const [orgs, lots, tx, subs, logistics, delay, impact, priceHistory, points] = await Promise.all([
    db.one<{ sellers: number; buyers: number; active: number; total: number; pending: number }>(`select count(*) filter (where can_sell)::int sellers, count(*) filter (where can_buy)::int buyers, count(*)::int total,
      count(*) filter (where verification_status in ('pending','manual_review'))::int pending,
      count(*) filter (where exists (select 1 from transactions t where (t.seller_org_id = o.id or t.buyer_org_id = o.id) and t.created_at > now() - interval '90 days') or exists (select 1 from lots l where l.seller_org_id = o.id and l.created_at > now() - interval '90 days'))::int active
      from organizations o where status = 'active'`),
    db.one<{ published: number; sold: number; expired: number; live: number }>(`select count(*) filter (where published_at is not null)::int published, count(*) filter (where status in ('paye','a_retirer','livre','receptionne','cloture'))::int sold, count(*) filter (where status = 'expire')::int expired, count(*) filter (where status = 'publie')::int live from lots`),
    db.one<{ gmv: string; platform: string; fees: string; refunds: string; n: number }>(`select coalesce(sum(lot_price_cents),0) gmv, coalesce(sum(platform_revenue_cents),0) platform, coalesce(sum(payment_fee_cents),0) fees, coalesce(sum(refunded_cents),0) refunds, count(*)::int n from transactions where paid_at is not null`),
    db.one<{ mrr: string; rse: number; setup: string; subs: number }>(`select coalesce(sum(p.monthly_price_cents) filter (where o.subscription_status in ('active')),0) mrr, count(*) filter (where o.rse_option)::int rse,
      coalesce(sum(p.setup_fee_cents) filter (where o.connector_setup_paid),0) setup, count(*) filter (where o.subscription_status in ('active','trialing'))::int subs from organizations o join plans p on p.code = o.plan`),
    db.one<{ pickup: number; delivery: number }>(`select count(*) filter (where logistics = 'enlevement')::int pickup, count(*) filter (where logistics = 'livraison')::int delivery from transactions where paid_at is not null`),
    db.one<{ days: number | null }>(`select avg(extract(epoch from (t.paid_at - l.published_at)) / 86400)::float days from transactions t join lots l on l.id = t.lot_id where t.paid_at is not null and l.published_at is not null`),
    impactLines({}),
    db.query<{ material: string; month: string; avg_eur_t: number; n: number }>(`select l.material, to_char(date_trunc('month', t.paid_at), 'YYYY-MM') as month, avg(l.price_per_t_cents)::float / 100 as avg_eur_t, count(*)::int n
      from transactions t join lots l on l.id = t.lot_id where t.paid_at is not null group by 1, 2 order by 2 desc, 1 limit 24`),
    db.query<{ id: string; lat: number; lng: number; can_sell: boolean; can_buy: boolean }>("select id, lat, lng, can_sell, can_buy from organizations where lat is not null and status = 'active'"),
  ]);
  const rseCents = (subs?.rse ?? 0) * Number(s.rse_option_monthly_cents);
  const caMonthly = Number(subs?.mrr ?? 0) + rseCents;
  const totalLog = (logistics?.pickup ?? 0) + (logistics?.delivery ?? 0);
  const noBuyerRate = lots && lots.sold + lots.expired > 0 ? (lots.expired / (lots.sold + lots.expired)) * 100 : null;
  const maxPrice = Math.max(1, ...priceHistory.map((p) => p.avg_eur_t));
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Pilotage" subtitle="Volume des ventes via la plateforme ≠ chiffre d'affaires La Bonne Chute." actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=transactions">⬇ Export CSV</a>} />
      <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Usines actives (90 j)" value={orgs?.active ?? 0} hint={`${orgs?.total} organisations — ${orgs?.pending} à vérifier`} />
        <Stat label="Vendeurs / acheteurs" value={`${orgs?.sellers} / ${orgs?.buyers}`} />
        <Stat label="Lots publiés / vendus" value={`${lots?.published} / ${lots?.sold}`} hint={`${lots?.live} en ligne`} />
        <Stat label="Tonnes réutilisées" value={`${num(impact.impact.tonnesReused, 2)} t`} />
        <Stat label="Volume des ventes (GMV)" value={eur(tx?.gmv, { decimals: false })} hint={`${tx?.n} transactions payées`} />
        <Stat label="CA La Bonne Chute — transactions" value={eur(Number(tx?.platform ?? 0), { decimals: false })} hint="Frais acheteur + commissions vendeur" />
        <Stat label="CA récurrent mensuel" value={eur(caMonthly, { decimals: false })} hint={`Abonnements ${eur(subs?.mrr, { decimals: false })} + certificats seuls ${eur(rseCents, { decimals: false })} — connecteurs ${eur(subs?.setup, { decimals: false })} (unique)`} />
        <Stat label="Frais de paiement (estimés)" value={eur(tx?.fees, { decimals: false })} hint={`Remboursé : ${eur(tx?.refunds, { decimals: false })}`} />
        <Stat label="kg CO2e évités" value={impact.impact.co2AvoidedKg == null ? "non calculé" : num(impact.impact.co2AvoidedKg)} hint={impact.impact.co2Note ?? undefined} />
        <Stat label="Délai moyen de vente" value={delay?.days == null ? "—" : `${num(delay.days, 1)} j`} />
        <Stat label="Lots sans acheteur" value={noBuyerRate == null ? "—" : `${num(noBuyerRate, 0)} %`} hint="expirés / (vendus + expirés)" />
        <Stat label="Enlèvement / livraison" value={totalLog ? `${Math.round(((logistics?.pickup ?? 0) / totalLog) * 100)} / ${Math.round(((logistics?.delivery ?? 0) / totalLog) * 100)}` : "—"} hint="Cible 70 / 30" />
      </section>
      <div className="grid gap-4 lg:grid-cols-2">
        <Card>
          <h2 className="mb-3 font-bold">Densité vendeurs (orange) / acheteurs (vert) par bassin</h2>
          <LotsMap height={360} points={points.map((p) => ({ id: p.id, lat: p.lat, lng: p.lng, label: p.can_sell && p.can_buy ? "Vendeur et acheteur" : p.can_sell ? "Vendeur" : "Acheteur", color: p.can_sell ? "#d9480f" : "#1f8a4c" }))} />
          <p className="mt-2 text-xs text-muted">Positions agrégées, aucune donnée nominative affichée.</p>
        </Card>
        <Card>
          <h2 className="mb-3 font-bold">Historique des prix de vente réels (€/t moyen, par mois)</h2>
          <ul className="flex flex-col gap-1.5 text-sm">
            {priceHistory.map((p) => (
              <li key={p.material + p.month} className="grid grid-cols-[120px_1fr_70px] items-center gap-2">
                <span>{p.month} — {materialLabel(p.material)}</span>
                <span className="h-3 rounded bg-green" style={{ width: `${(p.avg_eur_t / maxPrice) * 100}%` }} aria-hidden />
                <span className="text-right">{num(p.avg_eur_t, 0)} € ({p.n})</span>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-xs text-muted">Base pour un futur prix calculé sur l&apos;historique (voir ROADMAP).</p>
        </Card>
      </div>
      <Card>
        <h2 className="mb-3 font-bold">Tonnes réutilisées par matière</h2>
        <Table head={["Matière", "Tonnes", "kg CO2e"]} rows={impact.impact.byMaterial.map((m) => [materialLabel(m.material), num(m.tonnes, 3), m.co2AvoidedKg == null ? "non calculé" : num(m.co2AvoidedKg)])} />
      </Card>
    </div>
  );
}
