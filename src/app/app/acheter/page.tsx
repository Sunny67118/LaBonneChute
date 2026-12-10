import Link from "next/link";
import { BellRing, Leaf, Pause, Play, PiggyBank, Plus, Search, ShoppingBag } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { buyDashboard, last12Months, sellDashboard } from "@/server/dashboard";
import { impactLines } from "@/server/impact-service";
import { Card, EmptyState, Flash, Kpi, MaterialDot, Section, Timeline } from "@/components/ui";
import { NextActionCard, Overview } from "@/components/dashboard";
import { CountUp } from "@/components/count-up";
import { LotCard } from "@/components/lot-card";
import { LotsMap } from "@/components/lots-map";
import { toggleAlertAction } from "@/app/actions/misc";
import { eur, materialLabel, num } from "@/lib/format";
import { nowMs } from "@/lib/time";
import { buyerSteps } from "@/lib/tx-steps";
import { canForecast } from "@/server/forecast-access";
import { listNeeds } from "@/server/supply";
import { getNumber } from "@/server/settings";
import { TrafficLight, verdictLevel } from "@/components/supply/verdict";

export const metadata = { title: "Acheter — tableau de bord" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const [d, impact, both, forecast] = await Promise.all([buyDashboard(org), impactLines({ orgId: org.id, role: "buyer" }), org.can_sell ? sellDashboard(org) : Promise.resolve(null), canForecast(org.id)]);
  const [needs, target] = forecast ? await Promise.all([listNeeds(org.id), getNumber("coverage_target_probability")]) : [[], 0.9];
  const first = ctx.user.full_name?.split(" ")[0];
  const frequent = [...new Set([...d.alerts.map((a) => a.material), "acier", "bois", "aluminium", "plastique"])].slice(0, 5);
  return (
    <div className="flex flex-col gap-6">
      <Flash sp={sp} />
      <header className="rise">
        <p className="text-sm text-text-2">{org.name}</p>
        <h1 className="font-display text-3xl font-bold sm:text-4xl">Bonjour{first ? ` ${first}` : ""}.</h1>
      </header>

      {both && <Overview labels={last12Months().map((m) => m.label)} sell={{ netCents: both.totals.netCents, gainCents: both.totals.gainCents, series: both.series.map((m) => m.gainCents) }} buy={{ savedCents: d.totals.savedCents, openCount: d.totals.openCount, series: d.series.map((m) => m.savedCents) }} />}

      <NextActionCard a={d.next} />

      {/* Mon approvisionnement (N3) : un verdict par besoin, accessible en un clic */}
      {needs.length > 0 && (
        <Section title="Mon approvisionnement" action={<Link href="/app/acheter/approvisionnement" className="text-sm font-semibold text-accent">Tout voir</Link>}>
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {needs.slice(0, 6).map((n) => (
              <li key={n.id}>
                <Link href={`/app/acheter/approvisionnement/${n.id}`} className="flex h-full flex-col gap-1.5 rounded-xl border border-line bg-bg-2 p-3 text-sm hover:border-line-strong">
                  <span className="font-semibold">{n.name}</span>
                  <TrafficLight level={verdictLevel(n.coverage?.probability, target, (n.coverage?.sources.length ?? 0) > 0)} size="sm" />
                </Link>
              </li>
            ))}
          </ul>
        </Section>
      )}

      {/* Recherche rapide */}
      <section aria-label="Recherche rapide" className="grain blueprint rounded-[20px] border border-line bg-bg-2 p-4 sm:p-6">
        <form action="/app/acheter/catalogue" role="search" className="flex flex-col gap-3 sm:flex-row">
          <label className="relative flex-1">
            <span className="sr-only">Quelle matière cherchez-vous ?</span>
            <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-text-3" aria-hidden />
            <input name="q" placeholder="Quelle matière cherchez-vous ? (ex. tôle inox 304L, chêne)" className="h-14 w-full rounded-[16px] border border-line bg-bg-1 pl-12 pr-4 text-base placeholder:text-text-3 focus:border-accent focus:outline-none" />
          </label>
          <button className="inline-flex h-14 items-center justify-center gap-2 rounded-[16px] bg-accent px-6 font-semibold text-on-accent transition hover:brightness-110 active:scale-[0.98]">
            <Search className="h-5 w-5" aria-hidden /> Trouver
          </button>
        </form>
        <div className="mt-3 flex flex-wrap gap-2">
          {frequent.map((m) => (
            <Link key={m} href={`/app/acheter/catalogue?matiere=${m}`} className="transition hover:-translate-y-0.5">
              <MaterialDot material={m} label={materialLabel(m)} className="min-h-9 px-3 text-sm" />
            </Link>
          ))}
        </div>
      </section>

      <section aria-label="Indicateurs" className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi label="Économisé vs neuf" tone="success" value={<CountUp value={d.totals.savedCents} kind="eur0" />} series={d.series.map((m) => m.savedCents)} icon={<PiggyBank className="h-4 w-4" aria-hidden />} hint="12 mois, prix de référence" />
        <Kpi label="Achats en cours" value={<CountUp value={d.totals.openCount} />} series={d.series.map((m) => m.spentCents)} icon={<ShoppingBag className="h-4 w-4" aria-hidden />} hint={`${d.favCount} favori(s)`} />
        <Kpi label="Alertes actives" value={<CountUp value={d.totals.activeAlerts} />} icon={<BellRing className="h-4 w-4" aria-hidden />} hint={`rayon par défaut ${d.radius} km`} />
        <Kpi label="Tonnes réutilisées" tone="success" value={<CountUp value={impact.impact.tonnesReused} kind="t" />} series={d.series.map((m) => m.tonnes)} icon={<Leaf className="h-4 w-4" aria-hidden />} hint="matière vierge évitée" />
      </section>

      <Section title="Nouveautés pour vous" action={<Link href="/app/acheter/catalogue" className="text-sm font-semibold text-accent">Tout le catalogue</Link>}>
        {d.fresh.length === 0 ? (
          <EmptyState chuti="Comment trouver de la matière près de chez moi ?" title="Aucun lot dans votre rayon pour l'instant">Créez une alerte : vous serez prévenu dès qu&apos;un lot est publié.</EmptyState>
        ) : (
          <div className="-mx-1 flex snap-x snap-mandatory gap-4 overflow-x-auto px-1 pb-3 stagger" aria-label="Carrousel de lots">
            {d.fresh.map((l) => (
              <div key={l.id} className="snap-start">
                <LotCard
                  size="sm"
                  canFavorite
                  href={`/app/acheter/catalogue/${l.id}`}
                  lot={{ ...l, photo: l.photo, distance: l.d, verified: l.seller_verified, newMidEurT: l.new_mid, isNew: nowMs() - new Date(l.published_at).getTime() < 3 * 86400_000 }}
                />
              </div>
            ))}
          </div>
        )}
      </Section>

      <div className="grid gap-4 lg:grid-cols-[1.2fr_1fr]">
        <Section title="Mes achats en cours" action={<Link href="/app/acheter/achats" className="text-sm font-semibold text-accent">Historique</Link>}>
          {d.open.length === 0 ? (
            <Card><p className="text-sm text-text-2">Aucun achat en cours.</p></Card>
          ) : (
            <div className="flex flex-col gap-3">
              {d.open.slice(0, 4).map((t) => {
                const { steps, current } = buyerSteps(t.status, t.logistics);
                return (
                  <Link key={t.id} href={t.status === "en_attente_paiement" ? `/app/acheter/paiement/${t.id}` : `/app/acheter/achats/${t.id}`} className="lift rounded-[16px] border border-line bg-bg-2 p-4 hover:border-line-strong">
                    <div className="mb-3 flex items-center justify-between gap-2">
                      <span className="min-w-0">
                        <span className="block truncate font-semibold">{t.title}</span>
                        <span className="tabular text-xs text-text-2">{t.reference} · {eur(t.buyer_total_cents)}</span>
                      </span>
                      <MaterialDot material={t.material} label={materialLabel(t.material)} />
                    </div>
                    <Timeline steps={steps.map((s) => ({ label: s }))} current={current} failed={t.status === "litige"} />
                  </Link>
                );
              })}
            </div>
          )}
        </Section>
        <Section title="Mes alertes" action={<Link href="/app/acheter/alertes" className="inline-flex items-center gap-1 text-sm font-semibold text-accent"><Plus className="h-4 w-4" aria-hidden /> Nouvelle alerte</Link>}>
          {d.alerts.length === 0 ? (
            <Card><p className="text-sm text-text-2">Aucune alerte. Créez-en une pour être prévenu des nouveaux lots.</p></Card>
          ) : (
            <div className="grid gap-2">
              {d.alerts.slice(0, 5).map((a) => (
                <div key={a.id} className={`flex items-center gap-3 rounded-[14px] border border-line bg-bg-2 p-3 ${a.active ? "" : "opacity-60"}`}>
                  <MaterialDot material={a.material} label={materialLabel(a.material)} />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="tabular">{a.radius_km} km</span>
                    {a.form && ` · ${a.form}`}
                    {a.max_price_per_t_cents && <span className="tabular"> · ≤ {eur(a.max_price_per_t_cents, { decimals: false })}/t</span>}
                    <span className="block text-xs text-text-2">{a.active ? `${a.matches} lot(s) correspondant(s)` : "En pause"}</span>
                  </span>
                  <form action={toggleAlertAction}>
                    <input type="hidden" name="id" value={a.id} />
                    <input type="hidden" name="back" value="/app/acheter" />
                    <button className="grid h-10 w-10 place-items-center rounded-full border border-line hover:bg-bg-3" aria-label={a.active ? "Mettre l'alerte en pause" : "Réactiver l'alerte"}>
                      {a.active ? <Pause className="h-4 w-4" aria-hidden /> : <Play className="h-4 w-4" aria-hidden />}
                    </button>
                  </form>
                </div>
              ))}
            </div>
          )}
        </Section>
      </div>

      {org.lat != null && org.lng != null && (
        <Section title={`Lots à moins de ${d.radius} km`}>
          <LotsMap
            height={320}
            center={[org.lat, org.lng]}
            radiusKm={d.radius}
            points={d.fresh.map((l) => ({ id: l.id, lat: l.lat, lng: l.lng, label: l.title, material: l.material, href: `/app/acheter/catalogue/${l.id}`, price: eur(l.total_price_cents, { decimals: false }) }))}
          />
        </Section>
      )}

      <Card className="flex flex-col gap-1 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Impact de vos achats</p>
          <p className="text-sm"><strong className="tabular text-success">{num(impact.impact.tonnesReused, 2)} t</strong> de matière vierge évitée {impact.impact.co2AvoidedKg != null && <>· {num(impact.impact.co2AvoidedKg)} kg CO2e</>}</p>
        </div>
        <Link href="/app/impact" className="text-sm font-semibold text-accent">Voir mon impact</Link>
      </Card>
    </div>
  );
}
