"use client";
/**
 * Toasts : les messages de succès (?ok=…) apparaissent par le bas avec une barre de temps,
 * s'empilent et se ferment seuls. Les erreurs restent affichées dans la page (Flash) : elles ne disparaissent pas.
 */
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { CircleCheck, X } from "lucide-react";
import { duration, ease } from "@/lib/motion";
import { undoAction } from "@/app/actions/flows";

type T = { id: number; text: string; undo?: string };
const LIFETIME = 6000;

export function pushToast(text: string) {
  window.dispatchEvent(new CustomEvent("lbc-toast", { detail: text }));
}

export function Toaster() {
  const sp = useSearchParams();
  const path = usePathname();
  const [items, setItems] = useState<T[]>([]);

  useEffect(() => {
    const ok = sp.get("ok");
    if (!ok) return;
    const undo = sp.get("annuler") ?? undefined;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronisation avec l'URL après une action serveur
    setItems((l) => (l.some((x) => x.text === ok) ? l : [...l.slice(-2), { id: Date.now(), text: ok, undo }]));
  }, [sp, path]);

  useEffect(() => {
    const on = (e: Event) => setItems((l) => [...l.slice(-2), { id: Date.now() + Math.random(), text: (e as CustomEvent<string>).detail }]);
    window.addEventListener("lbc-toast", on);
    return () => window.removeEventListener("lbc-toast", on);
  }, []);

  useEffect(() => {
    if (items.length === 0) return;
    const t = setTimeout(() => setItems((l) => l.slice(1)), LIFETIME);
    return () => clearTimeout(t);
  }, [items]);

  return (
    <MotionConfig reducedMotion="user">
      <div aria-live="polite" role="status" className="pointer-events-none fixed inset-x-0 bottom-20 z-[90] flex flex-col items-center gap-2 px-4 lg:bottom-6 lg:items-end">
        <AnimatePresence initial={false}>
          {items.map((t) => (
            <motion.div
              key={t.id}
              layout
              initial={{ opacity: 0, y: 16, scale: 0.98 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, transition: { duration: duration.fast, ease: ease.exit } }}
              transition={{ duration: duration.base, ease: ease.enter }}
              className="glass pointer-events-auto relative w-full max-w-sm overflow-hidden rounded-[14px] border border-line elevated"
            >
              <div className="flex items-start gap-3 p-3.5 pr-10">
                <CircleCheck className="mt-0.5 h-5 w-5 shrink-0 text-success" aria-hidden />
                <p className="text-sm">{t.text}</p>
              </div>
              {t.undo && (
                <form action={undoAction} className="px-3.5 pb-3">
                  <input type="hidden" name="token" value={t.undo} />
                  <button className="rounded-lg border border-line px-3 py-1.5 text-sm font-semibold hover:bg-bg-3">Annuler</button>
                </form>
              )}
              <button type="button" onClick={() => setItems((l) => l.filter((x) => x.id !== t.id))} className="absolute right-2 top-2 grid h-8 w-8 place-items-center rounded-lg text-text-2 hover:bg-bg-3" aria-label="Fermer">
                <X className="h-4 w-4" aria-hidden />
              </button>
              <span aria-hidden className="absolute bottom-0 left-0 h-0.5 bg-success" style={{ animation: `toast-timer ${LIFETIME}ms linear both` }} />
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
