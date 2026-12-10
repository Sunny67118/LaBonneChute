import Link from "next/link";
import { Camera, CopyPlus, FileSpreadsheet, Gauge, HandCoins, Leaf, Package, Plug, TrendingUp } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { buyDashboard, last12Months, sellDashboard } from "@/server/dashboard";
import { impactLines } from "@/server/impact-service";
import { Alert, Card, Flash, Kpi, Section } from "@/components/ui";
import { ActivityFeed, LotPipeline, matPhrase, NextActionCard, Overview, TipCard } from "@/components/dashboard";
import { CountUp } from "@/components/count-up";
import { LotsMap } from "@/components/lots-map";
import { blurCoordinate } from "@/lib/geo";
import { eur, num } from "@/lib/format";

export const metadata = { title: "Vendre — tableau de bord" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const [d, impact, both] = await Promise.all([
    sellDashboard(org),
    impactLines({ orgId: org.id, role: "seller" }),
    org.can_buy ? buyDashboard(org) : Promise.resolve(null),
  ]);
  const buyerPoints =
    org.lat == null
      ? []
      : await (await getDb()).query<{ id: string; lat: number; lng: number; material: string }>(
          `select a.id, a.lat, a.lng, a.material from buyer_alerts a where a.active and a.organization_id <> $1 and distance_km(a.lat, a.lng, $2, $3) <= a.radius_km limit 60`,
          [org.id, org.lat, org.lng],
        );
  // Raccourci « Remettre en vente » : les 3 derniers lots vendus.
  const lastSold = await (await getDb()).query<{ id: string; title: string; estimated_weight_kg: string; sold_at: string }>(
    `select l.id, l.title, l.estimated_weight_kg, max(t.created_at) sold_at from lots l join transactions t on t.lot_id = l.id
     where l.seller_org_id = $1 and t.status not in ('en_attente_paiement','annule','rembourse') group by l.id order by sold_at desc limit 3`,
    [org.id],
  );
  const first = ctx.user.full_name?.split(" ")[0];
  const net = d.series.map((m) => m.netCents);
  return (
    <div className="flex flex-col gap-6">
      <Flash sp={sp} />
      <header className="rise">
        <p className="text-sm text-text-2">{org.name}</p>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Bonjour{first ? ` ${first}` : ""}.</h1>
      </header>

      {both && <Overview labels={last12Months().map((m) => m.label)} sell={{ netCents: d.totals.netCents, gainCents: d.totals.gainCents, series: d.series.map((m) => m.gainCents) }} buy={{ savedCents: both.totals.savedCents, openCount: both.totals.openCount, series: both.series.map((m) => m.savedCents) }} />}

      <NextActionCard a={d.next} />

      {org.verification_status !== "verified" && <Alert tone="info">Vérification de votre entreprise en cours par l&apos;équipe. Le badge « vérifié » rassure les acheteurs.</Alert>}

      {/* Action principale */}
      <section aria-label="Déclarer des chutes" className="grid gap-3 sm:grid-cols-[1.6fr_1fr_1fr]">
        <Link href="/app/vendre/declarer" className="group grain relative flex min-h-32 items-center gap-4 overflow-hidden rounded-[20px] bg-accent p-5 text-on-accent shadow-[0_16px_40px_-18px_var(--accent)] transition active:scale-[0.99]">
          <span className="grid h-14 w-14 place-items-center rounded-2xl bg-black/15 transition-transform duration-300 group-hover:scale-110">
            <Camera className="h-7 w-7" aria-hidden />
          </span>
          <span>
            <span className="block font-display text-2xl font-bold">Déclarer des chutes</span>
            <span className="block text-sm opacity-80">Une photo de la benne : matière, poids et prix proposés en 30 secondes.</span>
          </span>
        </Link>
        <Link href="/app/vendre/declarer?mode=excel" className="lift flex flex-col justify-center gap-1 rounded-[20px] border border-line bg-bg-2 p-4 hover:border-line-strong">
          <FileSpreadsheet className="h-5 w-5 text-accent" aria-hidden />
          <span className="font-semibold">Import Excel / CSV</span>
          <span className="text-xs text-text-2">{org.plan === "essentiel" ? "Avec la formule Volume" : "Des dizaines de lots d'un coup"}</span>
        </Link>
        <Link href="/app/vendre/declarer?mode=api" className="lift flex flex-col justify-center gap-1 rounded-[20px] border border-line bg-bg-2 p-4 hover:border-line-strong">
          <Plug className="h-5 w-5 text-accent" aria-hidden />
          <span className="font-semibold">Connecteur ERP / API</span>
          <span className="text-xs text-text-2">{org.plan === "connecte" ? "Clés, webhooks, journal" : "Avec la formule Connecté"}</span>
        </Link>
      </section>

      {/* KPI */}
      <section aria-label="Indicateurs" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Encaissé ce mois" value={<CountUp value={d.monthNetCents} kind="eur0" />} series={net} icon={<HandCoins className="h-4 w-4" aria-hidden />} hint={`${eur(d.totals.netCents, { decimals: false })} sur 12 mois`} />
        <Kpi label="Gain vs ferrailleur" tone="success" value={<CountUp value={d.totals.gainCents} kind="eur0" />} series={d.series.map((m) => m.gainCents)} icon={<TrendingUp className="h-4 w-4" aria-hidden />} hint="cumul 12 mois, prix de référence" />
        <Kpi label="Lots en ligne" value={<CountUp value={d.lotsLive} />} series={d.series.map((m) => m.tonnes)} icon={<Package className="h-4 w-4" aria-hidden />} hint="visibles des acheteurs proches" />
        <Kpi label="Tonnes réutilisées" tone="success" value={<CountUp value={impact.impact.tonnesReused} kind="t" />} series={d.series.map((m) => m.tonnes)} icon={<Leaf className="h-4 w-4" aria-hidden />} hint="détournées de la benne" />
      </section>

      <Section title="Pipeline de lots" action={<Link href="/app/vendre/lots" className="text-sm font-semibold text-accent">Tous mes lots</Link>}>
        <LotPipeline lots={d.pipeline} />
      </Section>

      {lastSold.length > 0 && (
        <Section title="Vos derniers lots vendus : remettre en vente">
          <ul className="grid gap-2 sm:grid-cols-3">
            {lastSold.map((l) => (
              <li key={l.id}>
                <Link href={`/app/vendre/lots/${l.id}/remettre`} className="flex h-full items-center justify-between gap-2 rounded-xl border border-line bg-bg-2 p-3 hover:bg-bg-3">
                  <span className="min-w-0">
                    <span className="line-clamp-1 font-semibold">{l.title}</span>
                    <span className="text-xs text-text-3">{num(Number(l.estimated_weight_kg), 0)} kg</span>
                  </span>
                  <CopyPlus aria-hidden className="h-5 w-5 shrink-0 text-accent" />
                  <span className="sr-only">Remettre en vente</span>
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      <div className="grid gap-4 lg:grid-cols-[1.1fr_1fr]">
        <Card>
          <h2 className="mb-4 font-display text-lg font-semibold">Activité récente</h2>
          <ActivityFeed items={d.recent} />
        </Card>
        <Card className="flex flex-col gap-3">
          <div>
            <h2 className="font-display text-lg font-semibold">Acheteurs autour de vous</h2>
            <p className="text-sm text-text-2">{d.buyersNear[0] ? matPhrase(d.buyersNear[0].material, d.buyersNear[0].n) : "Aucune alerte acheteur dans votre zone pour l'instant."}</p>
          </div>
          {org.lat != null && org.lng != null && (
            <LotsMap
              height={220}
              zoom={8}
              center={[org.lat, org.lng]}
              radiusKm={50}
              points={buyerPoints.map((b) => ({ id: b.id, lat: blurCoordinate(b.lat), lng: blurCoordinate(b.lng), label: "Acheteur (position approximative)", material: b.material }))}
            />
          )}
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <TipCard tip={d.tip} />
        <Card className="flex flex-col gap-2">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Impact</p>
          <p className="tabular font-display text-2xl font-bold text-success">{num(impact.impact.tonnesReused, 2)} t</p>
          <p className="text-sm text-text-2">{impact.impact.co2AvoidedKg == null ? "CO2 non calculé tant qu'aucun facteur ADEME sourcé n'est renseigné." : `${num(impact.impact.co2AvoidedKg)} kg CO2e évités`}</p>
          <Link href="/app/impact" className="mt-auto text-sm font-semibold text-accent">Obtenir mon certificat</Link>
        </Card>
        {d.plan.isEssentiel ? (
          <Card className="flex flex-col gap-2">
            <p className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3"><Gauge className="h-3.5 w-3.5" aria-hidden /> Formule</p>
            <p className="text-sm">À partir de <strong className="tabular">{d.plan.formattedBreakEven}</strong> de ventes par mois, la formule Volume est plus rentable que la commission de 6 %.</p>
            <div className="mt-1 h-2 overflow-hidden rounded-full bg-bg-3" role="meter" aria-valuemin={0} aria-valuemax={d.plan.breakEvenCents} aria-valuenow={d.plan.avgMonthlySalesCents} aria-label="Vos ventes mensuelles moyennes par rapport au seuil">
              <div className="h-full rounded-full bg-accent transition-[width] duration-700" style={{ width: `${Math.min(100, (d.plan.avgMonthlySalesCents / d.plan.breakEvenCents) * 100)}%` }} />
            </div>
            <p className="tabular text-xs text-text-2">Moyenne sur 3 mois : {eur(d.plan.avgMonthlySalesCents, { decimals: false })}/mois</p>
            <Link href="/app/abonnement" className="mt-auto text-sm font-semibold text-accent">Simuler</Link>
          </Card>
        ) : (
          <Card className="flex flex-col gap-2">
            <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Formule</p>
            <p className="text-sm">Vous êtes abonné : <strong>0 % de commission</strong> sur vos ventes.</p>
            <Link href="/app/abonnement" className="mt-auto text-sm font-semibold text-accent">Gérer mon abonnement</Link>
          </Card>
        )}
      </div>
    </div>
  );
}
