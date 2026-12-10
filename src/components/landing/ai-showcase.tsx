/**
 * Vitrine « IA » de l'accueil public : ce que l'IA fait réellement dans La Bonne Chute
 * (vision photo, prévision ML des arrivages, couverture des besoins, alertes, recherche sémantique).
 * Les chiffres du graphique et du verdict sont un EXEMPLE fictif, signalé comme tel.
 */
import Link from "next/link";
import { ArrowRight, BellRing, Camera, Gauge, Search, Sparkles, TrendingUp } from "lucide-react";

// Exemple fictif : 12 semaines d'historique puis 12 semaines de prévision (cas prudent / probable / favorable).
const HIST = [52, 60, 48, 66, 58, 62, 40, 70, 56, 64, 60, 58];
const BASE = 140;
const X0 = 12;
const STEP = 13.4;
const NOW = X0 + HIST.length * STEP + 2;
const FC_W = 300 - NOW;
const fx = (k: number) => NOW + (k / 11) * FC_W;
const MED = [80, 78, 82, 77, 79, 76, 80, 78, 75, 79, 77, 78];
const HALF = (k: number) => 10 + k * 2.6; // la fourchette s'élargit avec l'horizon
const upper = MED.map((y, k) => `${fx(k).toFixed(1)},${(y - HALF(k)).toFixed(1)}`);
const lower = MED.map((y, k) => `${fx(k).toFixed(1)},${(y + HALF(k) * 1.25).toFixed(1)}`).reverse();
const BAND = `M${upper.join(" L")} L${lower.join(" L")} Z`;
const MEDIAN = `M${MED.map((y, k) => `${fx(k).toFixed(1)},${y}`).join(" L")}`;

function ForecastDemo() {
  return (
    <svg viewBox="0 0 320 160" className="h-auto w-full" role="img" aria-label="Exemple de prévision : 12 semaines d'arrivages passés en barres, puis une fourchette de prévision sur 12 semaines qui s'élargit avec le temps, et la courbe du cas probable.">
      <path d={`M8 ${BASE}H312`} stroke="var(--line-strong, #888)" strokeWidth="1" />
      {HIST.map((h, k) => (
        <rect key={k} x={X0 + k * STEP} y={BASE - h} width="9" height={h} rx="2" fill="var(--accent-sell)" opacity={0.85} className="rise" style={{ animationDelay: `${k * 45}ms` }} />
      ))}
      <path d={`M${NOW} 18V${BASE}`} stroke="var(--text-3)" strokeWidth="1" strokeDasharray="3 3" />
      <text x={NOW - 4} y="14" textAnchor="end" fontSize="9" fill="var(--text-3)">passé</text>
      <text x={NOW + 4} y="14" fontSize="9" fill="var(--text-3)">prévision IA · 12 sem.</text>
      <path d={BAND} fill="var(--info)" opacity="0.22" className="rise" style={{ animationDelay: "650ms" }} />
      <path d={MEDIAN} fill="none" stroke="var(--info)" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round" pathLength={1} className="draw" style={{ ["--len" as string]: 1, animationDelay: "800ms", animationDuration: "1.6s" }} />
    </svg>
  );
}

const CAPS = [
  { Icon: Camera, t: "Une photo suffit", b: "L'IA reconnaît la matière et la forme, estime le poids et pré-remplit la fiche. Vous vérifiez, vous publiez.", tag: "Toutes formules" },
  { Icon: TrendingUp, t: "Les arrivages prévus 12 semaines à l'avance", b: "Un modèle d'apprentissage automatique apprend le rythme de chaque atelier voisin et prévoit ses dépôts, avec une fourchette : cas prudent, probable, favorable.", tag: "Connecté" },
  { Icon: Gauge, t: "« Serai-je approvisionné ? »", b: "La probabilité que les chutes de vos voisins couvrent votre consommation, ce qu'il faut prévoir en neuf, et ce qui se passe si une source s'arrête.", tag: "Connecté" },
  { Icon: BellRing, t: "Prévenu avant la rupture", b: "Dépôt attendu qui n'arrive pas, source moins fiable, nouvelle source compatible : vous le savez avant d'être à court.", tag: "Connecté" },
  { Icon: Search, t: "Une recherche qui comprend", b: "Tapez « tôle inox pour une cuve » : le catalogue comprend le sens de la demande, pas seulement les mots.", tag: "Toutes formules" },
];

const TRUST = [
  "Une fourchette honnête, pas un chiffre magique",
  "Le modèle n'est activé que s'il bat une méthode statistique simple",
  "Réentraîné toutes les 4 semaines",
  "Les volumes exacts des vendeurs ne sont jamais montrés",
];

export function AiShowcase() {
  return (
    <section id="ia" aria-labelledby="ia-titre" className="relative scroll-mt-20 overflow-hidden border-b border-line bg-bg-1">
      <div className="pointer-events-none absolute -right-40 -top-40 h-[28rem] w-[28rem] rounded-full opacity-20 blur-3xl" style={{ background: "radial-gradient(circle, var(--info), transparent 70%)" }} aria-hidden />
      <div className="relative mx-auto max-w-7xl px-6 py-20">
        <p className="inline-flex items-center gap-2 rounded-full border border-info/40 bg-info/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.18em] text-info">
          <Sparkles aria-hidden className="h-3.5 w-3.5" /> Intelligence artificielle
        </p>
        <h2 id="ia-titre" className="mt-4 max-w-3xl font-display text-4xl font-bold leading-tight sm:text-5xl">
          L&apos;IA qui voit venir vos chutes.
        </h2>
        <p className="mt-4 max-w-2xl text-lg text-text-2">
          La Bonne Chute apprend le rythme de chaque atelier voisin : qui dépose quoi, à quelle fréquence, en quelle quantité.
          Vous savez <strong className="text-text-1">12 semaines à l&apos;avance</strong> si leurs chutes couvriront votre consommation, et quoi commander en neuf, et quand.
        </p>

        <div className="mt-12 grid items-start gap-10 lg:grid-cols-[1.05fr_1fr]">
          {/* Démonstration visuelle */}
          <div className="edge rounded-3xl border border-line bg-bg-2 p-5 sm:p-6">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-lg font-semibold">Acier S235 · mes sources voisines</p>
              <span className="rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-3">Exemple · données de démonstration</span>
            </div>
            <div className="mt-4"><ForecastDemo /></div>
            <p className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-text-3">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-sm bg-accent-sell" aria-hidden /> dépôts passés</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-0.5 w-4 bg-info" aria-hidden /> cas probable</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-4 rounded-sm bg-info/25" aria-hidden /> du cas prudent au cas favorable</span>
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <div className="rise rounded-2xl border border-accent-buy/40 bg-accent-buy/10 p-4" style={{ animationDelay: "1.4s" }}>
                <p className="flex items-center gap-2 text-sm font-semibold text-accent-buy"><span className="h-3 w-3 rounded-full bg-accent-buy" aria-hidden /> Couvert</p>
                <p className="mt-1 font-display text-2xl font-bold">9 chances sur 10</p>
                <p className="text-sm text-text-2">de recevoir vos 6 t sur 12 semaines.</p>
              </div>
              <div className="rise rounded-2xl border border-line bg-bg-3/60 p-4" style={{ animationDelay: "1.6s" }}>
                <p className="text-sm font-semibold">Que faire maintenant ?</p>
                <p className="mt-1 text-sm text-text-2">Rien à commander en neuf ce mois-ci. Si votre source principale s&apos;arrête, prévoyez environ 1 t vers la semaine 9.</p>
              </div>
            </div>
          </div>

          {/* Capacités */}
          <ul className="stagger flex flex-col gap-3">
            {CAPS.map(({ Icon, t, b, tag }) => (
              <li key={t} className="lift flex gap-4 rounded-2xl border border-line bg-bg-2 p-4">
                <span className="grid h-11 w-11 shrink-0 place-items-center rounded-xl bg-info/15 text-info"><Icon aria-hidden className="h-5 w-5" /></span>
                <span className="min-w-0">
                  <span className="flex flex-wrap items-center gap-2">
                    <strong className="font-display text-base">{t}</strong>
                    <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${tag === "Connecté" ? "bg-accent/15 text-accent" : "border border-line text-text-3"}`}>{tag}</span>
                  </span>
                  <span className="mt-1 block text-sm text-text-2">{b}</span>
                </span>
              </li>
            ))}
          </ul>
        </div>

        <ul className="mt-10 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
          {TRUST.map((x) => (
            <li key={x} className="flex items-start gap-2 rounded-xl border border-line bg-bg-2/60 px-3 py-2.5 text-text-2">
              <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-info" aria-hidden />{x}
            </li>
          ))}
        </ul>

        <div className="mt-10 flex flex-wrap items-center gap-3">
          <Link href="/tarifs" className="lift inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-accent px-5 py-2.5 text-sm font-semibold text-on-accent">
            Découvrir la formule Connecté <ArrowRight aria-hidden className="h-4 w-4" />
          </Link>
          <Link href="/comment-ca-marche#previsions" className="inline-flex min-h-11 items-center gap-2 rounded-[12px] border border-line px-5 py-2.5 text-sm font-semibold hover:border-line-strong">
            Comment l&apos;IA prévoit
          </Link>
        </div>
        <p className="mt-4 max-w-3xl text-xs text-text-3">
          Prévisions informatives, sans engagement des vendeurs, incluses dans la formule Connecté. La lecture des photos et la recherche intelligente sont ouvertes à toutes les formules.
        </p>
      </div>
    </section>
  );
}
