"use client";
import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import clsx from "clsx";
import { Download, ExternalLink, FileText, Fingerprint, Search, X } from "lucide-react";
import { duration, ease } from "@/lib/motion";

export interface DocRow {
  id: string;
  kind: string;
  kindLabel: string;
  number: string;
  url: string;
  date: string;
  reference: string | null;
  hash: string;
}

/** Liste filtrable des documents + aperçu PDF intégré (cadre de même origine, URL signée). */
export function DocumentsBrowser({ docs }: { docs: DocRow[] }) {
  const kinds = useMemo(() => Array.from(new Map(docs.map((d) => [d.kind, d.kindLabel])).entries()), [docs]);
  const [kind, setKind] = useState<string>("");
  const [q, setQ] = useState("");
  const [selected, setSelected] = useState<string | null>(docs[0]?.id ?? null);
  const list = docs.filter(
    (d) => (!kind || d.kind === kind) && (!q || `${d.number} ${d.reference ?? ""} ${d.kindLabel}`.toLowerCase().includes(q.toLowerCase())),
  );
  const current = docs.find((d) => d.id === selected) ?? null;

  if (docs.length === 0)
    return <p className="rounded-2xl border border-dashed border-line p-8 text-center text-sm text-text-2">Aucun document pour l&apos;instant : ils sont créés au paiement de chaque transaction.</p>;

  return (
    <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
      <div className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-2">
          <label className="relative min-w-48 flex-1">
            <span className="sr-only">Rechercher un document</span>
            <Search aria-hidden className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" />
            <input
              value={q}
              onChange={(e) => setQ(e.target.value)}
              placeholder="Numéro, transaction…"
              className="h-10 w-full rounded-xl border border-line bg-bg-1 pl-9 pr-3 text-sm outline-none focus:border-accent"
            />
          </label>
        </div>
        <div className="flex flex-wrap gap-1.5" role="group" aria-label="Filtrer par type">
          {[["", "Tous"] as [string, string], ...kinds].map(([k, label]) => (
            <button
              key={k}
              type="button"
              aria-pressed={kind === k}
              onClick={() => setKind(k)}
              className={clsx("rounded-full border px-3 py-1 text-xs transition-colors", kind === k ? "border-accent bg-accent/10 text-accent" : "border-line text-text-2 hover:border-line-strong")}
            >
              {label} <span className="tabular text-text-3">{k ? docs.filter((d) => d.kind === k).length : docs.length}</span>
            </button>
          ))}
          {(kind || q) && (
            <button type="button" onClick={() => { setKind(""); setQ(""); }} className="inline-flex items-center gap-1 rounded-full px-2 py-1 text-xs text-text-3 hover:text-text-1">
              <X aria-hidden className="h-3 w-3" /> Effacer
            </button>
          )}
        </div>
        <ul className="flex max-h-[70vh] flex-col gap-2 overflow-y-auto pr-1" aria-label="Documents">
          <AnimatePresence initial={false}>
            {list.map((d) => (
              <motion.li key={d.id} layout initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: duration.fast, ease: ease.standard }}>
                <button
                  type="button"
                  onClick={() => setSelected(d.id)}
                  aria-current={selected === d.id}
                  className={clsx(
                    "flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition-colors",
                    selected === d.id ? "border-accent bg-accent/5" : "border-line bg-bg-2 hover:border-line-strong",
                  )}
                >
                  <span className={clsx("grid h-9 w-9 shrink-0 place-items-center rounded-lg", selected === d.id ? "bg-accent text-on-accent" : "bg-bg-3 text-text-2")}>
                    <FileText aria-hidden className="h-4 w-4" />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold">{d.kindLabel}</span>
                    <span className="tabular block truncate text-xs text-text-3">
                      {d.number}
                      {d.reference && ` · ${d.reference}`}
                    </span>
                  </span>
                  <span className="tabular shrink-0 text-xs text-text-3">{d.date}</span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
          {list.length === 0 && <li className="p-4 text-sm text-text-2">Aucun document ne correspond.</li>}
        </ul>
      </div>

      <div className="flex min-h-[60vh] flex-col overflow-hidden rounded-2xl border border-line bg-bg-2 lg:sticky lg:top-20 lg:h-[calc(100vh-7rem)]">
        {current ? (
          <>
            <div className="flex flex-wrap items-center gap-2 border-b border-line p-3">
              <div className="min-w-0 flex-1">
                <p className="font-semibold">{current.kindLabel}</p>
                <p className="flex items-center gap-1 text-xs text-text-3" title="Empreinte SHA-256 : prouve que le document n'a pas été modifié">
                  <Fingerprint aria-hidden className="h-3 w-3" />
                  <span className="tabular">{current.number} · {current.hash.slice(0, 16)}…</span>
                </p>
              </div>
              <a href={current.url} target="_blank" rel="noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm hover:border-line-strong">
                <ExternalLink aria-hidden className="h-4 w-4" /> Ouvrir
              </a>
              <a href={current.url} download className="inline-flex h-9 items-center gap-1.5 rounded-lg bg-accent px-3 text-sm font-semibold text-on-accent">
                <Download aria-hidden className="h-4 w-4" /> Télécharger
              </a>
            </div>
            <iframe key={current.id} src={current.url} title={`Aperçu : ${current.kindLabel} ${current.number}`} className="h-full w-full flex-1 bg-white" />
          </>
        ) : (
          <p className="m-auto text-sm text-text-2">Sélectionnez un document pour l&apos;aperçu.</p>
        )}
      </div>
    </div>
  );
}
