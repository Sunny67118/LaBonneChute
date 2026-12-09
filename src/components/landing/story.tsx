"use client";
import { useEffect, useRef, useState } from "react";
import clsx from "clsx";
import { Camera, FileCheck2, MapPin, ScanLine, Tag } from "lucide-react";
import { MaterialArt } from "../material-art";

const SCENES = [
  { icon: Camera, kicker: "1 · La benne", title: "Une photo de la benne.", body: "Fin de série, chutes de profilés : un scan du QR code de l'atelier ou une photo suffit. Pas de fiche à remplir." },
  { icon: ScanLine, kicker: "2 · L'IA reconnaît", title: "Matière, forme, poids.", body: "La reconnaissance propose acier S235, profilés, ~1,2 t. Vous validez ou corrigez en un geste ; la confiance est affichée." },
  { icon: Tag, kicker: "3 · Le prix juste", title: "Entre 40 et 60 % du neuf.", body: "Le prix suggéré se cale sur le neuf, et vous voyez en direct ce que vous gagnez par rapport au ferrailleur." },
  { icon: MapPin, kicker: "4 · Le voisin achète", title: "À moins de 50 km.", body: "Les ateliers proches sont alertés. Paiement sécurisé : l'argent est retenu jusqu'à la pesée à la réception." },
  { icon: FileCheck2, kicker: "5 · Zéro paperasse", title: "Tout est généré.", body: "Certificat de cession, facture, registre des déchets et certificat d'impact ODD 12, prêts pour vos appels d'offres." },
];

/** Visuel de chaque scène (SVG/CSS, aucune image lourde). */
function SceneVisual({ i, active }: { i: number; active: boolean }) {
  return (
    <div className={clsx("absolute inset-0 grid place-items-center transition-all duration-500", active ? "scale-100 opacity-100" : "pointer-events-none scale-95 opacity-0")} aria-hidden>
      {i === 0 && (
        <div className="relative w-4/5">
          <MaterialArt material="acier" form="profilé" seed="story-benne" className="aspect-[4/3] h-auto rounded-2xl" />
          <div className={clsx("absolute inset-0 rounded-2xl bg-white", active ? "animate-[fade-out_400ms_ease-out_200ms_both]" : "opacity-0")} />
        </div>
      )}
      {i === 1 && (
        <div className="relative w-4/5 overflow-hidden rounded-2xl">
          <MaterialArt material="acier" form="profilé" seed="story-benne" className="aspect-[4/3] h-auto" />
          <div className="absolute inset-x-0 top-0 h-1/3 bg-gradient-to-b from-transparent via-accent-sell/40 to-transparent" style={{ animation: active ? "scan 1.6s var(--ease-standard) infinite" : "none" }} />
          <span className="rise absolute left-[18%] top-[30%] h-[40%] w-[60%] rounded border-2 border-accent-sell" />
          <span className="rise absolute left-[18%] top-[22%] rounded bg-accent-sell px-2 py-0.5 text-xs font-bold text-on-accent" style={{ animationDelay: "300ms" }}>Acier S235 · 94 %</span>
        </div>
      )}
      {i === 2 && (
        <div className="w-4/5 rounded-2xl border border-line bg-bg-2 p-6">
          <p className="text-sm text-text-2">Part du prix du neuf</p>
          <p className="tabular font-display text-5xl font-bold text-accent-sell">50 %</p>
          <div className="relative mt-4 h-3 rounded-full bg-bg-3">
            <div className="absolute inset-y-0 left-[37.5%] right-[37.5%] rounded-full bg-accent-sell/30" />
            <div className={clsx("absolute top-1/2 h-6 w-6 -translate-x-1/2 -translate-y-1/2 rounded-full border-4 border-bg-2 bg-accent-sell shadow transition-[left] duration-700", active ? "left-1/2" : "left-[20%]")} />
          </div>
          <div className="mt-6 flex justify-between text-sm">
            <span className="text-text-3">Ferrailleur <strong className="tabular text-text-2">150 €/t</strong></span>
            <span>La Bonne Chute <strong className="tabular text-accent-sell">438 €/t</strong></span>
          </div>
        </div>
      )}
      {i === 3 && (
        <svg viewBox="0 0 300 220" className="w-4/5">
          <rect width="300" height="220" rx="16" fill="var(--bg-2)" stroke="var(--line)" />
          {Array.from({ length: 11 }, (_, k) => <path key={k} d={`M${k * 30} 0V220`} stroke="var(--grid-line)" />)}
          {Array.from({ length: 8 }, (_, k) => <path key={`h${k}`} d={`M0 ${k * 30}H300`} stroke="var(--grid-line)" />)}
          <circle cx="110" cy="150" r="70" fill="none" stroke="var(--accent-buy)" strokeDasharray="4 6" opacity=".5" />
          <path d="M110 150 C140 110 170 90 205 62" fill="none" stroke="var(--accent-buy)" strokeWidth="3" strokeLinecap="round" pathLength={1} className={active ? "draw" : ""} style={{ ["--len" as string]: 1 }} />
          <circle cx="110" cy="150" r="7" fill="var(--accent-sell)" />
          <circle cx="205" cy="62" r="7" fill="var(--accent-buy)" className={active ? "pulse-once" : ""} />
          <text x="120" y="178" fill="var(--text-2)" fontSize="11">Strasbourg</text>
          <text x="160" y="50" fill="var(--text-2)" fontSize="11">Haguenau · 28 km</text>
        </svg>
      )}
      {i === 4 && (
        <div className="relative h-56 w-4/5">
          {["Certificat de cession", "Facture", "Registre des déchets", "Certificat d'impact"].map((d, k) => (
            <div
              key={d}
              className="absolute inset-x-0 rounded-xl border border-line bg-[#f7f5ef] p-4 text-sm font-semibold text-[#1c2126] shadow-lg transition-transform duration-500"
              style={{ top: `${k * 14}%`, transform: active ? `translateY(0) rotate(${(k - 1.5) * 1.5}deg)` : "translateY(30px)", transitionDelay: `${k * 80}ms` }}
            >
              {d}
            </div>
          ))}
          {active && <span className="stamp absolute -right-2 bottom-0 grid h-20 w-20 place-items-center rounded-full border-4 border-[#1f8a5b] text-center text-xs font-extrabold text-[#1f8a5b]">ODD<br />12</span>}
        </div>
      )}
    </div>
  );
}

/**
 * Histoire en 5 scènes épinglées (desktop) : GSAP + ScrollTrigger chargés dynamiquement
 * (hors bundle initial). Mobile, sans JavaScript ou en mouvement réduit : scènes empilées, sans épinglage.
 */
export function Story() {
  const root = useRef<HTMLDivElement>(null);
  const [active, setActive] = useState(0);
  const [pinned, setPinned] = useState(false);

  useEffect(() => {
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const wide = window.matchMedia("(min-width: 1024px)").matches;
    if (reduce || !wide || !root.current) return;
    let cleanup = () => {};
    let cancelled = false;
    (async () => {
      const [{ gsap }, { ScrollTrigger }] = await Promise.all([import("gsap"), import("gsap/ScrollTrigger")]);
      if (cancelled || !root.current) return;
      gsap.registerPlugin(ScrollTrigger);
      setPinned(true);
      const st = ScrollTrigger.create({
        trigger: root.current,
        start: "top top",
        end: `+=${SCENES.length * 70}%`,
        pin: true,
        scrub: true,
        snap: { snapTo: 1 / (SCENES.length - 1), duration: { min: 0.15, max: 0.4 }, ease: "power1.inOut" },
        onUpdate: (self) => setActive(Math.min(SCENES.length - 1, Math.round(self.progress * (SCENES.length - 1)))),
      });
      cleanup = () => st.kill(true);
    })();
    return () => {
      cancelled = true;
      cleanup();
    };
  }, []);

  return (
    <section ref={root} aria-label="Comment ça marche, en 5 scènes" className="relative">
      {/* Version épinglée (desktop avec mouvement) */}
      <div className={clsx("mx-auto hidden h-screen max-w-7xl grid-cols-2 items-center gap-12 px-6", pinned && "lg:grid")}>
        <div>
          <ol className="mb-8 flex gap-2" aria-hidden>
            {SCENES.map((_, k) => (
              <li key={k} className="h-1 flex-1 overflow-hidden rounded-full bg-bg-3">
                <span className={clsx("block h-full bg-accent-sell transition-transform duration-500 origin-left", k <= active ? "scale-x-100" : "scale-x-0")} />
              </li>
            ))}
          </ol>
          <div className="relative min-h-64">
            {SCENES.map((s, k) => (
              <div key={s.kicker} className={clsx("absolute inset-0 transition-all duration-500", k === active ? "translate-y-0 opacity-100" : k < active ? "-translate-y-4 opacity-0" : "translate-y-4 opacity-0")} aria-hidden={k !== active}>
                <p className="flex items-center gap-2 text-sm font-semibold uppercase tracking-[0.18em] text-accent-sell"><s.icon className="h-4 w-4" /> {s.kicker}</p>
                <h3 className="mt-3 font-display text-5xl font-bold leading-tight">{s.title}</h3>
                <p className="mt-4 max-w-md text-lg text-text-2">{s.body}</p>
              </div>
            ))}
          </div>
        </div>
        <div className="relative aspect-square">
          {SCENES.map((_, k) => <SceneVisual key={k} i={k} active={k === active} />)}
        </div>
      </div>

      {/* Version empilée (mobile, sans JS, mouvement réduit) */}
      <ol className={clsx("mx-auto flex max-w-3xl flex-col gap-10 px-6 py-16", pinned && "lg:hidden")}>
        {SCENES.map((s, k) => (
          <li key={s.kicker} className="grid items-center gap-6 sm:grid-cols-2">
            <div>
              <p className="flex items-center gap-2 text-xs font-semibold uppercase tracking-[0.18em] text-accent-sell"><s.icon aria-hidden className="h-4 w-4" /> {s.kicker}</p>
              <h3 className="mt-2 font-display text-3xl font-bold">{s.title}</h3>
              <p className="mt-2 text-text-2">{s.body}</p>
            </div>
            <div className="relative aspect-[4/3]"><SceneVisual i={k} active /></div>
          </li>
        ))}
      </ol>
    </section>
  );
}
