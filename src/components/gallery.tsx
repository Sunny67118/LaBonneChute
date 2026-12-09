"use client";
/** Galerie de lot : grande image (élément partagé avec la carte du catalogue), miniatures, zoom plein écran. */
import { ViewTransition, useEffect, useRef, useState } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { Maximize2, X } from "lucide-react";
import clsx from "clsx";
import { spring } from "@/lib/motion";

export interface GalleryImage {
  src: string;
  srcSet?: string | null;
  blur?: string | null;
}

export function Gallery({ lotId, images, fallback }: { lotId: string; images: GalleryImage[]; fallback: React.ReactNode }) {
  const [i, setI] = useState(0);
  const [zoom, setZoom] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (!zoom) return;
    closeRef.current?.focus();
    const on = (e: KeyboardEvent) => {
      if (e.key === "Escape") setZoom(false);
      if (e.key === "ArrowRight") setI((x) => (x + 1) % images.length);
      if (e.key === "ArrowLeft") setI((x) => (x - 1 + images.length) % images.length);
    };
    window.addEventListener("keydown", on);
    return () => window.removeEventListener("keydown", on);
  }, [zoom, images.length]);
  return (
    <MotionConfig reducedMotion="user">
      <div className="flex flex-col gap-2">
        <div className="relative aspect-[16/10] overflow-hidden rounded-[20px] border border-line bg-bg-1">
          <ViewTransition name={`lot-${lotId}`} share="morph" default="none">
            <div className="h-full w-full">
              {images.length === 0 ? (
                fallback
              ) : (
                <AnimatePresence mode="wait" initial={false}>
                  <motion.img key={images[i].src} src={images[i].src} srcSet={images[i].srcSet ?? undefined} sizes="(min-width: 1024px) 60vw, 100vw" style={images[i].blur ? { backgroundImage: `url(${images[i].blur})`, backgroundSize: "cover" } : undefined} alt={`Photo ${i + 1} du lot`} className="h-full w-full object-cover" initial={{ opacity: 0, scale: 1.02 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.25 }} />
                </AnimatePresence>
              )}
            </div>
          </ViewTransition>
          {images.length > 0 && (
            <button type="button" onClick={() => setZoom(true)} className="glass absolute bottom-3 right-3 grid h-11 w-11 place-items-center rounded-full border border-line" aria-label="Agrandir la photo">
              <Maximize2 className="h-4 w-4" aria-hidden />
            </button>
          )}
          {images.length === 0 && <span className="glass absolute bottom-3 left-3 rounded-full px-3 py-1 text-xs text-text-2">Illustration — photo non fournie</span>}
        </div>
        {images.length > 1 && (
          <div className="flex gap-2 overflow-x-auto" role="tablist" aria-label="Miniatures">
            {images.map((img, k) => (
              <button key={img.src} type="button" role="tab" aria-selected={k === i} onClick={() => setI(k)} className={clsx("h-16 w-20 shrink-0 overflow-hidden rounded-lg border-2 transition", k === i ? "border-accent" : "border-transparent opacity-70 hover:opacity-100")}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={img.src} srcSet={img.srcSet ?? undefined} sizes="80px" alt={`Miniature ${k + 1}`} className="h-full w-full object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
      <AnimatePresence>
        {zoom && (
          <motion.div role="dialog" aria-modal="true" aria-label="Photo agrandie" className="fixed inset-0 z-[100] grid place-items-center bg-black/80 p-4 backdrop-blur-sm" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setZoom(false)}>
            <motion.img src={images[i].src} srcSet={images[i].srcSet ?? undefined} sizes="100vw" alt={`Photo ${i + 1} du lot, agrandie`} className="max-h-[88vh] max-w-full rounded-2xl object-contain" initial={{ scale: 0.92 }} animate={{ scale: 1 }} exit={{ scale: 0.95 }} transition={spring} onClick={(e) => e.stopPropagation()} />
            <button ref={closeRef} type="button" onClick={() => setZoom(false)} className="glass absolute right-4 top-4 grid h-11 w-11 place-items-center rounded-full" aria-label="Fermer">
              <X className="h-5 w-5" aria-hidden />
            </button>
          </motion.div>
        )}
      </AnimatePresence>
    </MotionConfig>
  );
}
