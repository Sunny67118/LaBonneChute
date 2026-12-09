/** Blocs des tableaux de bord /app (Vendre, Acheter, Vue d'ensemble). Un composant, deux configurations. */
import Link from "next/link";
import clsx from "clsx";
import { ArrowRight, BellRing, CircleCheck, Eye, HandCoins, Lightbulb, ShoppingBag, Sparkles, Star, TriangleAlert } from "lucide-react";
import { Card } from "./ui";
import { AreaChart } from "./charts";
import { MaterialArt } from "./material-art";
import type { NextAction } from "@/server/dashboard";
import { dateFr, eur, weight } from "@/lib/format";

export function NextActionCard({ a }: { a: NextAction }) {
  const Icon = a.tone === "warning" ? TriangleAlert : a.tone === "success" ? CircleCheck : Sparkles;
  const tone = a.tone === "warning" ? "text-warning bg-warning/12" : a.tone === "success" ? "text-success bg-success/12" : "text-accent bg-accent/12";
  return (
    <section aria-label="Prochaine action" className="grain blueprint edge relative overflow-hidden rounded-[20px] border border-line bg-bg-2 p-5 elevated sm:p-6">
      <div aria-hidden className="pointer-events-none absolute -right-24 -top-24 h-64 w-64 rounded-full opacity-30 blur-3xl" style={{ background: "var(--accent)" }} />
      <div className="relative flex flex-col gap-4 sm:flex-row sm:items-center">
        <span className={clsx("grid h-12 w-12 shrink-0 place-items-center rounded-2xl", tone, a.tone !== "success" && "pulse-once")}>
          <Icon className="h-6 w-6" aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Prochaine action</p>
          <h2 className="font-display text-xl font-semibold sm:text-2xl">{a.title}</h2>
          {a.body && <p className="mt-1 text-sm text-text-2">{a.body}</p>}
        </div>
        <Link href={a.href} className="group inline-flex min-h-12 items-center justify-center gap-2 rounded-[14px] bg-accent px-5 font-semibold text-on-accent shadow-[0_10px_30px_-12px_var(--accent)] transition hover:brightness-110 active:scale-[0.97]">
          {a.cta}
          <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
        </Link>
      </div>
    </section>
  );
}

const PIPE: { key: string; label: string; statuses: string[] }[] = [
  { key: "draft", label: "Brouillon", statuses: ["brouillon"] },
  { key: "live", label: "Publié", statuses: ["publie"] },
  { key: "paid", label: "Réservé / payé", statuses: ["reserve", "paye"] },
  { key: "pickup", label: "À retirer", statuses: ["a_retirer"] },
  { key: "done", label: "Réceptionné", statuses: ["receptionne"] },
];

/** Pipeline de lots (lecture seule) : les cartes changent de colonne quand le statut change. */
export function LotPipeline({ lots }: { lots: { id: string; title: string; material: string; form: string | null; status: string; total_price_cents: string; estimated_weight_kg: string }[] }) {
  return (
    <div className="-mx-1 flex snap-x gap-3 overflow-x-auto px-1 pb-2">
      {PIPE.map((col, ci) => {
        const items = lots.filter((l) => col.statuses.includes(l.status));
        return (
          <div key={col.key} className="flex w-56 shrink-0 snap-start flex-col gap-2 rounded-[16px] border border-line bg-bg-1/70 p-2.5" style={{ animation: `rise 480ms var(--ease-enter) ${ci * 50}ms both` }}>
            <div className="flex items-center justify-between px-1">
              <p className="text-xs font-semibold uppercase tracking-wide text-text-2">{col.label}</p>
              <span className="tabular rounded-full bg-bg-3 px-2 text-xs font-semibold">{items.length}</span>
            </div>
            {items.slice(0, 4).map((l) => (
              <Link key={l.id} href={`/app/vendre/lots/${l.id}`} className="lift flex items-center gap-2 rounded-[12px] border border-line bg-bg-2 p-2 hover:border-line-strong">
                <span className="h-10 w-12 shrink-0 overflow-hidden rounded-lg">
                  <MaterialArt material={l.material} form={l.form} seed={l.id} label="" />
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-xs font-semibold">{l.title}</span>
                  <span className="tabular block text-[11px] text-text-2">
                    {weight(l.estimated_weight_kg)} · {eur(l.total_price_cents, { decimals: false })}
                  </span>
                </span>
              </Link>
            ))}
            {items.length > 4 && <p className="px-1 text-xs text-text-3">+ {items.length - 4} autre(s)</p>}
            {items.length === 0 && <p className="rounded-lg border border-dashed border-line px-2 py-4 text-center text-xs text-text-3">Vide</p>}
          </div>
        );
      })}
    </div>
  );
}

const ACT_ICON: Record<string, typeof Eye> = { rating: Star, "lot.sold": HandCoins, "payment.released": HandCoins, "alert.match": BellRing, "tx.paid": ShoppingBag };

export function ActivityFeed({ items }: { items: { at: string; kind: string; text: string; href: string | null }[] }) {
  if (items.length === 0) return <p className="py-6 text-center text-sm text-text-2">Aucune activité pour l&apos;instant.</p>;
  return (
    <ol className="stagger relative flex flex-col gap-3 before:absolute before:bottom-2 before:left-[15px] before:top-2 before:w-px before:bg-line">
      {items.map((it, i) => {
        const Icon = ACT_ICON[it.kind] ?? Eye;
        const body = (
          <>
            <span className="relative z-10 grid h-8 w-8 shrink-0 place-items-center rounded-full border border-line bg-bg-2 text-accent">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
            <span className="min-w-0">
              <span className="block text-sm">{it.text}</span>
              <span className="block text-xs text-text-3">{dateFr(it.at, true)}</span>
            </span>
          </>
        );
        return (
          <li key={i}>
            {it.href ? (
              <Link href={it.href} className="flex items-start gap-3 rounded-lg hover:bg-bg-3/50">
                {body}
              </Link>
            ) : (
              <div className="flex items-start gap-3">{body}</div>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function TipCard({ tip }: { tip: { text: string; href: string } }) {
  return (
    <Card className="flex items-start gap-3">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[12px] bg-warning/12 text-warning">
        <Lightbulb className="h-5 w-5" aria-hidden />
      </span>
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Conseil du jour</p>
        <p className="mt-0.5 text-sm">{tip.text}</p>
        <Link href={tip.href} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-accent">
          J&apos;y vais <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
    </Card>
  );
}

/** Vue d'ensemble (organisation qui vend et achète). */
export function Overview({
  sell,
  buy,
  labels,
}: {
  sell: { netCents: number; gainCents: number; series: number[] };
  buy: { savedCents: number; openCount: number; series: number[] };
  labels: string[];
}) {
  return (
    <section aria-label="Vue d'ensemble" className="grid gap-4 rounded-[20px] border border-line bg-bg-1/70 p-4 sm:p-5 lg:grid-cols-[1fr_1fr_1.4fr]">
      <div className="flex flex-col gap-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-sell">Côté ventes</p>
        <p className="tabular font-display text-2xl font-bold">{eur(sell.netCents, { decimals: false })}</p>
        <p className="text-xs text-text-2">encaissés sur 12 mois · gain vs ferrailleur <strong className="text-success">{eur(sell.gainCents, { decimals: false })}</strong></p>
        <Link href="/app/vendre" className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-accent-sell">
          Mode Vendre <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      <div className="flex flex-col gap-2 border-line lg:border-l lg:pl-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-accent-buy">Côté achats</p>
        <p className="tabular font-display text-2xl font-bold">{eur(buy.savedCents, { decimals: false })}</p>
        <p className="text-xs text-text-2">économisés vs neuf · {buy.openCount} achat(s) en cours</p>
        <Link href="/app/acheter" className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-accent-buy">
          Mode Acheter <ArrowRight className="h-3.5 w-3.5" aria-hidden />
        </Link>
      </div>
      <AreaChart
        labels={labels}
        height={140}
        format={(n) => eur(n, { decimals: false })}
        series={[
          { name: "Gagné en vendant", values: sell.series, color: "var(--accent-sell)" },
          { name: "Économisé en achetant", values: buy.series, color: "var(--accent-buy)" },
        ]}
      />
    </section>
  );
}

const PARTITIVE: Record<string, string> = { acier: "de l'acier", aluminium: "de l'aluminium", inox: "de l'inox", cuivre_laiton: "du cuivre / laiton", bois: "du bois", plastique: "du plastique" };
export const matPhrase = (m: string, n: number) => `${n} acheteur${n > 1 ? "s" : ""} à proximité cherche${n > 1 ? "nt" : ""} ${PARTITIVE[m] ?? "de la matière"}`;
