"use client";
/** Compteur qui monte une seule fois à la première apparition (chiffres tabulaires : rien ne « saute »). */
import { useEffect, useRef, useState } from "react";

type Kind = "eur" | "eur0" | "t" | "int" | "pct" | "km";
const fmt = (n: number, kind: Kind) => {
  switch (kind) {
    case "eur":
      return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR" }).format(n / 100);
    case "eur0":
      return new Intl.NumberFormat("fr-FR", { style: "currency", currency: "EUR", maximumFractionDigits: 0 }).format(n / 100);
    case "t":
      return `${new Intl.NumberFormat("fr-FR", { maximumFractionDigits: n < 10 ? 2 : 1 }).format(n)} t`;
    case "pct":
      return `${Math.round(n)} %`;
    case "km":
      return `${Math.round(n)} km`;
    default:
      return new Intl.NumberFormat("fr-FR", { maximumFractionDigits: 0 }).format(n);
  }
};

export function CountUp({ value, kind = "int", duration = 1100, className }: { value: number; kind?: Kind; duration?: number; className?: string }) {
  const ref = useRef<HTMLSpanElement>(null);
  const [shown, setShown] = useState(value);
  const done = useRef(false);
  useEffect(() => {
    const el = ref.current;
    if (!el || done.current) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- point de départ de l'animation
    setShown(0);
    const io = new IntersectionObserver(
      ([e]) => {
        if (!e.isIntersecting || done.current) return;
        done.current = true;
        io.disconnect();
        const start = performance.now();
        const tick = (t: number) => {
          const k = Math.min(1, (t - start) / duration);
          setShown(value * (1 - Math.pow(1 - k, 3)));
          if (k < 1) requestAnimationFrame(tick);
        };
        requestAnimationFrame(tick);
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [value, duration]);
  return (
    <span ref={ref} className={`tabular ${className ?? ""}`}>
      <span className="sr-only">{fmt(value, kind)}</span>
      <span aria-hidden>{fmt(shown, kind)}</span>
    </span>
  );
}
