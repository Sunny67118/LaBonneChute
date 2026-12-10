"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";

export interface TourStep {
  selector: string;
  title: string;
  text: string;
}

/**
 * Visite guidée (N3) : 4 bulles ancrées sur les éléments de l'écran, affichée une seule fois (localStorage),
 * relançable par le bouton « Revoir la visite ». Ne bloque pas la page (le voile laisse passer les clics),
 * Échap ferme, le focus va sur la bulle, animations coupées si l'utilisateur réduit les animations.
 */
export function GuidedTour({ id, steps }: { id: string; steps: TourStep[] }) {
  const key = `lbc_tour_${id}`;
  const [i, setI] = useState<number | null>(null);
  const [rect, setRect] = useState<DOMRect | null>(null);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lecture unique du stockage local au montage
    if (localStorage.getItem(key) !== "done") setI(0);
    const restart = () => setI(0);
    window.addEventListener(`lbc-tour-${id}`, restart);
    return () => window.removeEventListener(`lbc-tour-${id}`, restart);
  }, [id, key]);

  const close = useCallback(() => {
    localStorage.setItem(key, "done");
    setI(null);
  }, [key]);

  useLayoutEffect(() => {
    if (i == null) return;
    const el = document.querySelector(steps[i]!.selector);
    if (!el) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- étape absente de l'écran : on passe
      if (i < steps.length - 1) setI(i + 1);
      else close();
      return;
    }
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    el.scrollIntoView({ block: "center", behavior: reduce ? "auto" : "smooth" });
    const update = () => setRect(el.getBoundingClientRect());
    const t = setTimeout(update, reduce ? 0 : 350);
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, { passive: true });
    return () => {
      clearTimeout(t);
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update);
    };
  }, [i, steps, close]);

  useEffect(() => {
    if (i == null) return;
    box.current?.focus();
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && close();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [i, close]);

  if (i == null || !rect) return null;
  const s = steps[i]!;
  const below = rect.bottom + 200 < window.innerHeight;
  const top = below ? rect.bottom + 12 : Math.max(12, rect.top - 12);
  const left = Math.min(Math.max(12, rect.left), window.innerWidth - 332);
  return (
    <>
      <div
        aria-hidden
        className="pointer-events-none fixed z-[80] rounded-2xl ring-2 ring-accent transition-all duration-300 motion-reduce:transition-none"
        style={{ top: rect.top - 6, left: rect.left - 6, width: rect.width + 12, height: rect.height + 12, boxShadow: "0 0 0 9999px rgb(0 0 0 / 0.35)" }}
      />
      <div
        ref={box}
        tabIndex={-1}
        role="dialog"
        aria-modal="false"
        aria-labelledby="tour-title"
        className="fixed z-[81] w-80 rounded-2xl border border-line bg-bg-2 p-4 text-sm shadow-xl outline-none"
        style={{ top, left, transform: below ? undefined : "translateY(-100%)" }}
      >
        <p className="text-xs text-text-3">Étape {i + 1} sur {steps.length}</p>
        <p id="tour-title" className="mt-1 font-semibold">{s.title}</p>
        <p className="mt-1 text-text-2">{s.text}</p>
        <div className="mt-3 flex items-center justify-between gap-2">
          <button type="button" onClick={close} className="rounded-lg px-2 py-1.5 text-text-2 hover:bg-bg-3">Passer</button>
          <button type="button" onClick={() => (i < steps.length - 1 ? setI(i + 1) : close())} className="rounded-lg bg-accent px-3 py-1.5 font-semibold text-on-accent">
            {i < steps.length - 1 ? "Suivant" : "Terminer"}
          </button>
        </div>
      </div>
    </>
  );
}

/** Bouton « Revoir la visite ». */
export function RestartTour({ id }: { id: string }) {
  return (
    <button type="button" onClick={() => window.dispatchEvent(new Event(`lbc-tour-${id}`))} className="underline">
      Revoir la visite guidée
    </button>
  );
}
