import Link from "next/link";
import { isDemoMode } from "@/lib/demo";
import { redirect } from "next/navigation";
import { ArrowRight, Sparkles, Building2, Factory, GraduationCap, Hammer, Landmark, Search, Store, Truck, Warehouse, Wrench } from "lucide-react";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { getPlans } from "@/server/settings";
import { ButtonLink } from "@/components/ui";
import { HeroLoop, PillarForecast, PillarLocal, PillarPhoto } from "@/components/illustrations";
import { CountUp } from "@/components/count-up";
import { SavingsSimulator } from "@/components/savings-simulator";
import { Story } from "@/components/landing/story";
import { AiShowcase } from "@/components/landing/ai-showcase";
import { OpenOnPhone } from "@/components/landing/open-on-phone";
import { InstallHint } from "@/components/install-hint";
import { compareWithRecycler } from "@/lib/pricing";
import { eur } from "@/lib/format";

export const metadata = {
  title: "La Bonne Chute — vos chutes valent plus",
  description: "Bourse locale des chutes industrielles en Alsace. L'IA lit vos photos et prévoit les arrivages de matière de vos voisins, 12 semaines à l'avance.",
};

const HEADLINE = ["Vos", "chutes", "valent", "plus."];

/** Icônes « tracées » des 3 étapes (SVG dessiné au chargement). */
function DrawnIcon({ d }: { d: string }) {
  return (
    <svg viewBox="0 0 48 48" className="h-12 w-12" aria-hidden>
      <path d={d} fill="none" stroke="var(--accent-sell)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" style={{ ["--len" as string]: 1 }} />
    </svg>
  );
}

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) redirect(ctx.user.is_admin && !ctx.org ? "/admin" : "/app");
  const db = await getDb();
  const [plans, stats] = await Promise.all([
    getPlans(),
    db.one<{ lots: number; tonnes: string | null; orgs: number; km: string | null }>(
      `select (select count(*)::int from lots where status = 'publie') as lots,
              (select sum(coalesce(t.actual_weight_kg, l.estimated_weight_kg)) / 1000 from transactions t join lots l on l.id = t.lot_id where t.status = 'libere') as tonnes,
              (select count(*)::int from organizations where status = 'active') as orgs,
              (select avg(distance_km) from transactions where status = 'libere') as km`,
    ),
  ]);
  const demo = isDemoMode();
  const ess = plans.find((p) => p.code === "essentiel");
  const vol = plans.find((p) => p.code === "volume");
  const rate = Number(ess?.seller_commission_rate ?? 0.06);
  // Exemple de référence : 20 t d'acier par an, ferrailleur 110–190 €/t, revente 300–600 €/t.
  const ex = compareWithRecycler(20, { min: 110, max: 190 }, { min: 300, max: 600 }, rate);
  const exMax = ex.netCents.max;

  return (
    <div className="overflow-x-clip">
      {/* ——— Héros ——— */}
      <section className="grain relative overflow-hidden border-b border-line">
        <svg className="hero-grid pointer-events-none absolute inset-0 h-full w-full" preserveAspectRatio="none" viewBox="0 0 100 100" aria-hidden>
          {Array.from({ length: 13 }, (_, k) => <path key={`v${k}`} d={`M${k * 8.33} 0V100`} pathLength={1} vectorEffect="non-scaling-stroke" style={{ animationDelay: `${k * 50}ms` }} />)}
          {Array.from({ length: 9 }, (_, k) => <path key={`h${k}`} d={`M0 ${k * 12.5}H100`} pathLength={1} vectorEffect="non-scaling-stroke" style={{ animationDelay: `${200 + k * 50}ms` }} />)}
        </svg>
        <div className="pointer-events-none absolute inset-0" aria-hidden>
          {Array.from({ length: 14 }, (_, k) => (
            <span key={k} className="particle" style={{ left: `${(k * 37) % 100}%`, top: `${40 + ((k * 23) % 55)}%`, ["--t" as string]: `${7 + (k % 5)}s`, ["--d" as string]: `${(k * 0.7) % 6}s`, ["--dx" as string]: `${(k % 2 ? 1 : -1) * (20 + k * 3)}px`, opacity: 0 }} />
          ))}
        </div>
        <div className="relative mx-auto grid max-w-7xl items-center gap-12 px-6 py-20 lg:grid-cols-[1.1fr_1fr] lg:py-28">
          <div>
            <p className="rise text-xs font-semibold uppercase tracking-[0.22em] text-accent-sell">Bourse locale des chutes industrielles · avec IA — Alsace</p>
            <h1 className="mt-4 font-display text-5xl font-bold leading-[1.02] sm:text-7xl">
              {HEADLINE.map((w, k) => (
                <span key={w} className="word mr-[0.22em]" style={{ animationDelay: `${120 + k * 90}ms` }}>{w}</span>
              ))}
            </h1>
            <p className="rise mt-6 max-w-xl text-lg text-text-2" style={{ animationDelay: "500ms" }}>
              Vendez vos chutes propres à un industriel voisin, plus cher qu&apos;au ferrailleur, <strong className="text-text-1">sans paperasse</strong>. Une photo : prix, paiement sécurisé, documents et preuve d&apos;impact suivent.
            </p>
            <ul className="rise mt-5 flex flex-wrap gap-2" style={{ animationDelay: "560ms" }} aria-label="Ce que fait l'IA">
              {["L'IA lit vos photos", "Arrivages prévus 12 semaines à l'avance", "Recherche qui comprend le sens"].map((x) => (
                <li key={x}>
                  <a href="#ia" className="inline-flex items-center gap-1.5 rounded-full border border-info/40 bg-info/10 px-3 py-1 text-xs font-semibold text-info hover:border-info">
                    <Sparkles aria-hidden className="h-3.5 w-3.5" />{x}
                  </a>
                </li>
              ))}
            </ul>
            <div className="mt-8 grid gap-3 sm:grid-cols-2">
              <Link href="/inscription?mode=vendre" className="lift rise group flex flex-col gap-2 rounded-2xl border border-accent-sell/40 bg-accent-sell/10 p-5 hover:border-accent-sell" style={{ animationDelay: "620ms" }}>
                <Store aria-hidden className="h-6 w-6 text-accent-sell" />
                <span className="font-display text-lg font-semibold">Je vends mes chutes</span>
                <span className="text-sm text-text-2">Une photo, un prix juste, un acheteur à côté.</span>
                <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent-sell">Commencer <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
              </Link>
              <Link href="/inscription?mode=acheter" className="lift rise group flex flex-col gap-2 rounded-2xl border border-accent-buy/40 bg-accent-buy/10 p-5 hover:border-accent-buy" style={{ animationDelay: "700ms" }}>
                <Search aria-hidden className="h-6 w-6 text-accent-buy" />
                <span className="font-display text-lg font-semibold">Je cherche de la matière</span>
                <span className="text-sm text-text-2">Acier, bois, plastique… à moins de 50 km.</span>
                <span className="mt-1 inline-flex items-center gap-1 text-sm font-semibold text-accent-buy">Trouver <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
              </Link>
            </div>
            <p className="rise mt-4 text-sm text-text-3" style={{ animationDelay: "780ms" }}>
              Ou <Link href="/catalogue" className="underline hover:text-text-1">parcourir les lots disponibles</Link> sans compte.
            </p>
          </div>
          <div className="relative">
            <div className="rise edge overflow-hidden rounded-[22px] border border-line" style={{ animationDelay: "300ms" }}>
              <HeroLoop className="h-auto w-full" title="Une chute sort d'un atelier, est photographiée, puis part en camion vers un atelier voisin qui la réemploie." />
            </div>
          </div>
        </div>
        <div className="relative mx-auto max-w-7xl px-6 pb-10">
          <OpenOnPhone />
          <InstallHint />
        </div>
      </section>

      {/* ——— Compteurs ——— */}
      <section className="border-b border-line bg-bg-1">
        <div className="mx-auto grid max-w-7xl grid-cols-2 gap-6 px-6 py-10 md:grid-cols-4">
          {[
            { v: stats?.lots ?? 0, kind: "int" as const, l: "lots en ligne" },
            { v: Number(stats?.tonnes ?? 0), kind: "t" as const, l: "de matière réemployée" },
            { v: stats?.orgs ?? 0, kind: "int" as const, l: "entreprises alsaciennes" },
            { v: Number(stats?.km ?? 0), kind: "km" as const, l: "de distance moyenne" },
          ].map((c) => (
            <div key={c.l}>
              <p className="tabular font-display text-4xl font-bold"><CountUp value={c.v} kind={c.kind} /></p>
              <p className="text-sm text-text-2">
                {c.l}
                {demo && <span className="ml-1.5 rounded-full border border-line px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-3">démo</span>}
              </p>
            </div>
          ))}
        </div>
        {demo && <p className="mx-auto max-w-7xl px-6 pb-4 text-xs text-text-3">Chiffres de la plateforme de démonstration (entreprises fictives).</p>}
      </section>

      {/* ——— IA ——— */}
      <AiShowcase />

      {/* ——— 3 piliers ——— */}
      <section aria-labelledby="piliers" className="mx-auto max-w-7xl px-6 py-20">
        <h2 id="piliers" className="font-display text-3xl font-bold">Trois piliers</h2>
        <div className="mt-8 grid gap-6 md:grid-cols-3">
          {[
            { Art: PillarPhoto, t: "Publier en une photo", b: "La photo suffit pour proposer la fiche, le prix et les documents. Vous vérifiez, vous publiez.", href: "/aide/tutoriels#photo" },
            { Art: PillarLocal, t: "Acheter à côté", b: "Des chutes propres à moins de 50 km, moins chères que le neuf, enlevées directement à l'atelier.", href: "/catalogue" },
            { Art: PillarForecast, t: "Anticiper grâce à l'IA", b: "L'IA prévoit les arrivages de vos voisins sur 12 semaines et vous dit si votre besoin sera couvert (formule Connecté).", href: "/comment-ca-marche#previsions" },
          ].map(({ Art, t, b, href }) => (
            <Link key={t} href={href} className="lift group flex flex-col gap-3 rounded-2xl border border-line bg-bg-2 p-4 hover:border-line-strong">
              <Art className="h-auto w-full" />
              <span className="font-display text-lg font-semibold">{t}</span>
              <span className="text-sm text-text-2">{b}</span>
              <span className="mt-auto inline-flex items-center gap-1 text-sm font-semibold text-accent">En savoir plus <ArrowRight aria-hidden className="h-4 w-4 transition-transform group-hover:translate-x-1" /></span>
            </Link>
          ))}
        </div>
        <p className="mt-6 text-sm text-text-2"><Link href="/comment-ca-marche" className="underline">Comment ça marche, en détail</Link> · <Link href="/connecteur-erp" className="underline">Connecteur ERP</Link> · <Link href="/aide/tutoriels" className="underline">Tutoriels illustrés</Link></p>
      </section>

      {/* ——— Histoire en 5 scènes ——— */}
      <Story />

      {/* ——— Comparateur ——— */}
      <section className="border-y border-line bg-bg-1">
        <div className="mx-auto grid max-w-7xl items-center gap-10 px-6 py-20 lg:grid-cols-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent-sell">Comparateur</p>
            <h2 className="mt-2 font-display text-4xl font-bold">20 t d&apos;acier par an : {eur(ex.gainCents.min, { decimals: false })} à {eur(ex.gainCents.max, { decimals: false })} de plus.</h2>
            <p className="mt-4 text-text-2">Au ferrailleur, vos chutes partent au prix de la ferraille. Revendues à un voisin entre 40 et 60 % du neuf, elles rapportent bien plus, commission de {Math.round(rate * 100)} % déduite.</p>
          </div>
          <div className="flex flex-col gap-5">
            {[
              { label: "Au ferrailleur (110–190 €/t)", min: ex.recyclerCents.min, max: ex.recyclerCents.max, color: "var(--text-3)" },
              { label: "Avec La Bonne Chute, net (300–600 €/t)", min: ex.netCents.min, max: ex.netCents.max, color: "var(--accent-sell)" },
            ].map((r, k) => (
              <div key={r.label}>
                <div className="mb-1 flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-text-2">{r.label}</span>
                  <span className="tabular font-display text-lg font-semibold">{eur(r.min, { decimals: false })} – {eur(r.max, { decimals: false })}</span>
                </div>
                <div className="relative h-5 overflow-hidden rounded-full bg-bg-3">
                  <div className="absolute inset-y-0 left-0 rounded-full opacity-40" style={{ width: `${(r.max / exMax) * 100}%`, background: r.color, animation: `rise 700ms var(--ease-enter) ${k * 150}ms both` }} />
                  <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${(r.min / exMax) * 100}%`, background: r.color, animation: `rise 700ms var(--ease-enter) ${k * 150 + 100}ms both` }} />
                </div>
              </div>
            ))}
            <p className="text-xs text-text-3">Valeurs indicatives, à valider auprès des usines (projet étudiant).</p>
          </div>
        </div>
      </section>

      {/* ——— Simulateur ——— */}
      <section className="mx-auto max-w-7xl px-6 py-20">
        <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent-sell">Simulateur</p>
        <h2 className="mt-2 font-display text-4xl font-bold">Et chez vous ?</h2>
        <div className="mt-8 rounded-3xl border border-line bg-bg-2 p-6 sm:p-10">
          <SavingsSimulator volumeMonthlyCents={Number(vol?.monthly_price_cents ?? 15900)} commissionRate={rate} />
        </div>
      </section>

      {/* ——— 3 étapes ——— */}
      <section id="comment" className="mx-auto max-w-7xl scroll-mt-20 px-6 pb-20">
        <div className="grid gap-4 md:grid-cols-3">
          {[
            ["M8 16h8l3-4h10l3 4h8v22H8z M24 34a7 7 0 1 0 0-14a7 7 0 0 0 0 14", "Une photo", "L'IA reconnaît la matière, estime le poids et propose un prix. Vous confirmez."],
            ["M6 30c6-10 12-10 18 0s12 10 18 0 M12 18a4 4 0 1 0 0-.1 M36 18a4 4 0 1 0 0-.1", "Un voisin achète", "Les acheteurs à moins de 50 km sont alertés. L'argent est retenu jusqu'à la réception."],
            ["M12 6h18l8 8v28H12z M30 6v8h8 M18 26l5 5 9-10", "Zéro paperasse", "Registre, certificat de cession, facture et certificat d'impact générés pour vous."],
          ].map(([d, t, b], k) => (
            <div key={t} className="lift rounded-2xl border border-line bg-bg-2 p-6">
              <DrawnIcon d={d} />
              <p className="mt-4 text-xs font-semibold text-text-3">Étape {k + 1}</p>
              <h3 className="font-display text-xl font-semibold">{t}</h3>
              <p className="mt-2 text-sm text-text-2">{b}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ——— Formules ——— */}
      <section className="border-y border-line bg-bg-1">
        <div className="mx-auto max-w-7xl px-6 py-20">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div>
              <p className="text-xs font-semibold uppercase tracking-[0.22em] text-accent-sell">Formules vendeur</p>
              <h2 className="mt-2 font-display text-4xl font-bold">Gratuit pour commencer.</h2>
              <p className="mt-2 text-text-2">Acheteurs : inscription et alertes gratuites, frais de service à l&apos;achat.</p>
            </div>
            <ButtonLink href="/tarifs" variant="secondary">Détail des tarifs</ButtonLink>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {plans.map((p) => (
              <div key={p.code} className={`edge lift rounded-2xl border bg-bg-2 p-6 ${p.code === "essentiel" ? "border-accent-sell/50" : "border-line"}`}>
                <h3 className="font-display text-xl font-semibold">{p.label}</h3>
                <p className="text-sm text-text-2">{p.entry_door}</p>
                <p className="tabular mt-4 font-display text-4xl font-bold">{eur(p.monthly_price_cents, { decimals: false })}<span className="text-base font-normal text-text-2"> /mois</span></p>
                <p className="mt-2 text-sm">Commission vendeur <strong>{Math.round(Number(p.seller_commission_rate) * 100)} %</strong></p>
                {Number(p.setup_fee_cents) > 0 && <p className="text-sm text-text-2">+ {eur(p.setup_fee_cents, { decimals: false })} d&apos;installation</p>}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ——— Ce que nous ne sommes pas / Pour qui ——— */}
      <section className="mx-auto grid max-w-7xl gap-10 px-6 py-20 lg:grid-cols-2">
        <div>
          <h2 className="font-display text-3xl font-bold">Ce que La Bonne Chute n&apos;est pas</h2>
          <ul className="mt-6 flex flex-col gap-4">
            {[
              [Warehouse, "Ni entrepôt", "Nous ne stockons rien : la matière va directement de l'atelier vendeur à l'atelier acheteur."],
              [Truck, "Ni transporteur", "Enlèvement direct, ou livraison par un transporteur partenaire au prix coûtant."],
              [Factory, "Ni ferrailleur, ni recycleur", "Nous ne fondons ni ne trions : la matière est réemployée telle quelle, par une entreprise voisine."],
              [Landmark, "Ni banque", "Le paiement passe par un prestataire agréé (Stripe). Aucune donnée de carte ne transite par nos serveurs."],
            ].map(([Icon, t, b]) => {
              const I = Icon as typeof Warehouse;
              return (
                <li key={t as string} className="flex gap-4">
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-bg-3 text-text-2"><I aria-hidden className="h-5 w-5" /></span>
                  <span><strong className="block">{t as string}</strong><span className="text-sm text-text-2">{b as string}</span></span>
                </li>
              );
            })}
          </ul>
        </div>
        <div>
          <h2 className="font-display text-3xl font-bold">Pour qui ?</h2>
          <div className="mt-6 grid gap-4 sm:grid-cols-2">
            <div className="rounded-2xl border border-accent-sell/30 bg-accent-sell/5 p-5">
              <p className="flex items-center gap-2 font-semibold text-accent-sell"><Factory aria-hidden className="h-5 w-5" /> Vendeurs</p>
              <p className="mt-2 text-sm text-text-2">Métallerie, mécanique, menuiserie, plasturgie, surstocks de fin de série.</p>
            </div>
            <div className="rounded-2xl border border-accent-buy/30 bg-accent-buy/5 p-5">
              <p className="flex items-center gap-2 font-semibold text-accent-buy"><Wrench aria-hidden className="h-5 w-5" /> Acheteurs</p>
              <p className="mt-2 text-sm text-text-2">Industriels, artisans, ateliers, écoles techniques et fablabs.</p>
              <p className="mt-3 flex gap-3 text-text-3" aria-hidden><Hammer className="h-4 w-4" /><GraduationCap className="h-4 w-4" /><Building2 className="h-4 w-4" /></p>
            </div>
          </div>
        </div>
      </section>

      {/* ——— Citation + CTA ——— */}
      <section className="grain blueprint relative overflow-hidden border-t border-line">
        <div className="mx-auto max-w-4xl px-6 py-24 text-center">
          <blockquote className="font-display text-3xl font-semibold leading-snug sm:text-4xl">« Chez vous, c&apos;est un déchet. Chez le voisin, c&apos;est un projet. »</blockquote>
          <div className="mt-10 flex flex-wrap justify-center gap-3">
            <ButtonLink href="/inscription?mode=vendre" variant="sell">Je vends mes chutes</ButtonLink>
            <ButtonLink href="/inscription?mode=acheter" variant="buy">Je cherche de la matière</ButtonLink>
          </div>
          <p className="mt-4 text-sm text-text-3">Inscription gratuite, sans engagement.</p>
        </div>
      </section>
    </div>
  );
}
