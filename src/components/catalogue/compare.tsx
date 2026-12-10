"use client";
/** Comparateur (K8.4) : sélection de 2 à 4 lots mémorisée sur l'appareil, barre d'action flottante. */
import { useSyncExternalStore } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Columns3, X } from "lucide-react";

const KEY = "lbc_compare";
const EVT = "lbc-compare";
export const MAX_COMPARE = 4;

function read(): string[] {
  try {
    const v = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return Array.isArray(v) ? v.filter((x) => typeof x === "string").slice(0, MAX_COMPARE) : [];
  } catch {
    return [];
  }
}
let cache = "[]";
const snapshot = () => {
  const v = JSON.stringify(read());
  if (v !== cache) cache = v;
  return cache;
};
const subscribe = (cb: () => void) => {
  window.addEventListener(EVT, cb);
  window.addEventListener("storage", cb);
  return () => {
    window.removeEventListener(EVT, cb);
    window.removeEventListener("storage", cb);
  };
};
function write(ids: string[]) {
  localStorage.setItem(KEY, JSON.stringify(ids.slice(0, MAX_COMPARE)));
  window.dispatchEvent(new Event(EVT));
}
const useCompare = () => JSON.parse(useSyncExternalStore(subscribe, snapshot, () => "[]")) as string[];

export function CompareToggle({ lotId, className }: { lotId: string; className?: string }) {
  const ids = useCompare();
  const on = ids.includes(lotId);
  const full = !on && ids.length >= MAX_COMPARE;
  return (
    <label className={clsx("inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-medium", on ? "border-accent bg-accent/12 text-accent" : "border-line bg-bg-1 text-text-2", full && "cursor-not-allowed opacity-50", className)}>
      <input type="checkbox" className="h-3.5 w-3.5 accent-[var(--accent)]" checked={on} disabled={full} onChange={() => write(on ? ids.filter((x) => x !== lotId) : [...ids, lotId])} />
      Comparer
    </label>
  );
}

export function CompareBar({ base = "/app/acheter/comparer" }: { base?: string }) {
  const ids = useCompare();
  if (ids.length === 0) return null;
  return (
    <div className="glass rise fixed inset-x-4 bottom-20 z-40 mx-auto flex max-w-lg items-center gap-3 rounded-2xl border border-line px-4 py-3 shadow-lg lg:bottom-6" role="region" aria-label="Comparateur">
      <Columns3 aria-hidden className="h-5 w-5 text-accent" />
      <span className="flex-1 text-sm">
        <strong>{ids.length}</strong> lot{ids.length > 1 ? "s" : ""} sélectionné{ids.length > 1 ? "s" : ""} (2 à {MAX_COMPARE})
      </span>
      <button type="button" onClick={() => write([])} className="grid h-10 w-10 place-items-center rounded-lg hover:bg-bg-3" aria-label="Vider la sélection">
        <X aria-hidden className="h-4 w-4" />
      </button>
      <Link href={`${base}?ids=${ids.join(",")}`} aria-disabled={ids.length < 2} className={clsx("inline-flex min-h-10 items-center rounded-[10px] bg-accent px-3 text-sm font-semibold text-on-accent", ids.length < 2 && "pointer-events-none opacity-50")}>
        Comparer
      </Link>
    </div>
  );
}
