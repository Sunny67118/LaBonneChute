"use client";
/**
 * Résultats du catalogue : liste (réorganisation fluide au filtrage) + carte côte à côte sur grand écran,
 * bascule animée Liste / Carte sur mobile ; clic sur un marqueur → la carte du lot glisse en bas.
 */
import Link from "next/link";
import { useState } from "react";
import { AnimatePresence, LayoutGroup, motion, MotionConfig } from "motion/react";
import clsx from "clsx";
import { ArrowRight, List, Map as MapIcon, MapPin, X } from "lucide-react";
import { LotsMap, type MapPoint } from "../lots-map";
import { duration, ease, spring, staggerDelay } from "@/lib/motion";

export interface LiteLot {
  id: string;
  title: string;
  price: string;
  perT: string;
  material: string;
  href: string;
  distance: number | null;
}

export function CatalogueResults({
  cards,
  points,
  lots,
  center,
  radiusKm,
}: {
  cards: { id: string; node: React.ReactNode }[];
  points: MapPoint[];
  lots: LiteLot[];
  center?: [number, number];
  radiusKm?: number;
}) {
  const [view, setView] = useState<"liste" | "carte">("liste");
  const [selected, setSelected] = useState<string | null>(null);
  const sel = lots.find((l) => l.id === selected);
  return (
    <MotionConfig reducedMotion="user">
      {/* Bascule mobile */}
      <div role="radiogroup" aria-label="Affichage" className="relative mb-4 grid w-full grid-cols-2 rounded-full border border-line bg-bg-1 p-1 text-sm font-semibold lg:hidden">
        {(["liste", "carte"] as const).map((v) => (
          <button key={v} type="button" role="radio" aria-checked={view === v} onClick={() => setView(v)} className={clsx("relative z-10 flex min-h-10 items-center justify-center gap-1.5 rounded-full", view === v ? "text-on-accent" : "text-text-2")}>
            {view === v && <motion.span layoutId="cat-view" className="absolute inset-0 -z-10 rounded-full bg-accent" transition={spring} />}
            {v === "liste" ? <List className="h-4 w-4" aria-hidden /> : <MapIcon className="h-4 w-4" aria-hidden />}
            {v === "liste" ? "Liste" : "Carte"}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(340px,40%)]">
        <div className={clsx(view === "carte" && "hidden lg:block")}>
          <LayoutGroup>
            <ul className="grid gap-4 sm:grid-cols-2 2xl:grid-cols-3">
              <AnimatePresence initial={true} mode="popLayout">
                {cards.map((c, i) => (
                  <motion.li
                    key={c.id}
                    layout
                    initial={{ opacity: 0, y: 12 }}
                    animate={{ opacity: 1, y: 0, transition: { delay: staggerDelay(i), duration: duration.slow, ease: ease.enter } }}
                    exit={{ opacity: 0, scale: 0.96, transition: { duration: duration.fast, ease: ease.exit } }}
                    onMouseEnter={() => setSelected(c.id)}
                  >
                    {c.node}
                  </motion.li>
                ))}
              </AnimatePresence>
            </ul>
          </LayoutGroup>
        </div>
        <div className={clsx("lg:sticky lg:top-40 lg:block lg:h-[calc(100vh-11rem)]", view === "liste" && "hidden")}>
          <div className="relative h-[70vh] overflow-hidden rounded-[20px] border border-line lg:h-full">
            <LotsMap points={points} center={center} radiusKm={radiusKm} height="100%" className="h-full" onSelect={setSelected} selectedId={selected} />
            <AnimatePresence>
              {sel && (
                <motion.div key={sel.id} initial={{ y: 40, opacity: 0 }} animate={{ y: 0, opacity: 1 }} exit={{ y: 40, opacity: 0 }} transition={spring} className="glass absolute inset-x-3 bottom-3 z-[500] rounded-[16px] border border-line p-3 elevated">
                  <div className="flex items-start gap-3">
                    <span aria-hidden className="mt-1 h-3 w-3 shrink-0 rounded-full" style={{ background: `var(--mat-${sel.material})` }} />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-semibold">{sel.title}</p>
                      <p className="tabular text-sm">
                        <strong>{sel.price}</strong> <span className="text-text-2">· {sel.perT}/t</span>
                        {sel.distance != null && (
                          <span className="ml-2 inline-flex items-center gap-1 text-text-2">
                            <MapPin className="h-3.5 w-3.5" aria-hidden />
                            {sel.distance} km
                          </span>
                        )}
                      </p>
                    </div>
                    <button type="button" onClick={() => setSelected(null)} className="grid h-9 w-9 place-items-center rounded-full hover:bg-bg-3" aria-label="Fermer">
                      <X className="h-4 w-4" aria-hidden />
                    </button>
                  </div>
                  <Link href={sel.href} className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-[12px] bg-accent text-sm font-semibold text-on-accent">
                    Voir le lot <ArrowRight className="h-4 w-4" aria-hidden />
                  </Link>
                </motion.div>
              )}
            </AnimatePresence>
          </div>
        </div>
      </div>
    </MotionConfig>
  );
}
