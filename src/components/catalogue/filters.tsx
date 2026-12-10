"use client";
/**
 * Barre de filtres collante du catalogue : puces de matière (pastille de couleur), forme, état, prix max,
 * distance en curseur (10–100 km), tri, recherche. Filtres actifs en puces supprimables ; l'URL fait foi.
 */
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState, useTransition } from "react";
import clsx from "clsx";
import { Loader2, Search, SlidersHorizontal, Sparkles, X } from "lucide-react";
import { CONDITIONS, FORMS, MATERIALS } from "@/lib/format";

const DIST = [10, 25, 50, 75, 100];

export interface Facet {
  key: string;
  label: string;
  type: string;
  unit: string | null;
  options: { value: string; label: string }[];
}

export function CatalogueFilters({
  count,
  hasOrigin,
  defaultRadius,
  searchMode = null,
  facets = [],
  requirements = [],
}: {
  count: number;
  hasOrigin: boolean;
  defaultRadius: number;
  searchMode?: "semantique" | "mots-cles" | null;
  facets?: Facet[];
  requirements?: { id: string; name: string }[];
}) {
  const router = useRouter();
  const path = usePathname();
  const sp = useSearchParams();
  const [pending, start] = useTransition();
  const [q, setQ] = useState(sp.get("q") ?? "");
  const [dist, setDist] = useState(Number(sp.get("distance") ?? defaultRadius) || defaultRadius);
  const [open, setOpen] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const push = (patch: Record<string, string | null>) => {
    const p = new URLSearchParams(sp.toString());
    for (const [k, v] of Object.entries(patch)) {
      if (v == null || v === "") p.delete(k);
      else p.set(k, v);
    }
    p.delete("ok");
    start(() => router.replace(`${path}?${p.toString()}`, { scroll: false }));
  };
  const debounced = (patch: Record<string, string | null>) => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => push(patch), 320);
  };
  useEffect(() => () => void (timer.current && clearTimeout(timer.current)), []);

  const material = sp.get("matiere");
  const active: [string, string][] = [];
  if (material) active.push(["matiere", MATERIALS.find((m) => m.code === material)?.label ?? material]);
  if (sp.get("forme")) active.push(["forme", sp.get("forme")!]);
  if (sp.get("etat")) active.push(["etat", CONDITIONS.find((c) => c.code === sp.get("etat"))?.label ?? ""]);
  if (sp.get("prix")) active.push(["prix", `≤ ${sp.get("prix")} €/t`]);
  if (sp.get("q")) active.push(["q", `« ${sp.get("q")} »`]);
  for (const f of facets) {
    const eq = sp.get(`f_${f.key}`);
    if (eq) active.push([`f_${f.key}`, `${f.label} : ${f.options.find((o) => o.value === eq)?.label ?? eq}`]);
    const mn = sp.get(`f_${f.key}_min`);
    if (mn) active.push([`f_${f.key}_min`, `${f.label} ≥ ${mn}${f.unit ? ` ${f.unit}` : ""}`]);
    const mx = sp.get(`f_${f.key}_max`);
    if (mx) active.push([`f_${f.key}_max`, `${f.label} ≤ ${mx}${f.unit ? ` ${f.unit}` : ""}`]);
  }
  if (sp.get("certif")) active.push(["certif", "Certificat joint"]);
  if (sp.get("score")) active.push(["score", `Fiche ≥ ${sp.get("score")} %`]);
  if (sp.get("besoin")) active.push(["besoin", `Pour vous : ${requirements.find((r) => r.id === sp.get("besoin"))?.name ?? "cahier des charges"}`]);

  const sel = "h-11 rounded-[12px] border border-line bg-bg-1 px-3 text-sm text-text-1 focus:border-accent focus:outline-none";
  return (
    <div className="glass sticky top-16 z-30 -mx-4 border-b border-line/70 px-4 py-3">
      <div className="flex flex-wrap items-center gap-2">
        <label className="relative min-w-48 flex-1">
          <span className="sr-only">Rechercher</span>
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" aria-hidden />
          <input
            value={q}
            onChange={(e) => {
              setQ(e.target.value);
              debounced({ q: e.target.value });
            }}
            placeholder="Décrivez votre besoin : « tube pour un châssis », « plexiglas », « chêne pour une table »…"
            aria-describedby="search-mode"
            className="h-11 w-full rounded-[12px] border border-line bg-bg-1 pl-9 pr-3 text-sm placeholder:text-text-3 focus:border-accent focus:outline-none"
          />
        </label>
        <div role="group" aria-label="Matière" className="flex gap-1.5 overflow-x-auto">
          {MATERIALS.filter((m) => m.code !== "autre").map((m) => {
            const on = material === m.code;
            return (
              <button
                key={m.code}
                type="button"
                aria-pressed={on}
                onClick={() => push({ matiere: on ? null : m.code })}
                className={clsx("inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-3 text-sm font-medium transition", on ? "border-accent bg-accent/12 text-text-1" : "border-line bg-bg-1 text-text-2 hover:border-line-strong hover:text-text-1")}
              >
                <span aria-hidden className="h-2.5 w-2.5 rounded-full" style={{ background: `var(--mat-${m.code})` }} />
                {m.label}
              </button>
            );
          })}
        </div>
        <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="inline-flex min-h-11 items-center gap-1.5 rounded-[12px] border border-line px-3 text-sm font-medium hover:bg-bg-3">
          <SlidersHorizontal className="h-4 w-4" aria-hidden /> Plus de filtres
        </button>
        <span className="tabular ml-auto inline-flex items-center gap-1.5 text-sm text-text-2" aria-live="polite">
          {pending && <Loader2 className="h-4 w-4 animate-spin" aria-hidden />}
          <strong className="text-text-1">{count}</strong> lot{count > 1 ? "s" : ""}
        </span>
      </div>

      {open && (
        <div className="rise mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            Forme
            <select className={sel} value={sp.get("forme") ?? ""} onChange={(e) => push({ forme: e.target.value })}>
              <option value="">Toutes</option>
              {FORMS.map((f) => (
                <option key={f}>{f}</option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            État
            <select className={sel} value={sp.get("etat") ?? ""} onChange={(e) => push({ etat: e.target.value })}>
              <option value="">Tous</option>
              {CONDITIONS.map((c) => (
                <option key={c.code} value={c.code}>
                  {c.label}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            Prix max (€/t)
            <input type="number" min={0} className={sel} defaultValue={sp.get("prix") ?? ""} onChange={(e) => debounced({ prix: e.target.value })} />
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            Trier par
            <select className={sel} value={sp.get("tri") ?? ""} onChange={(e) => push({ tri: e.target.value })}>
              <option value="">{searchMode === "semantique" ? "Pertinence" : hasOrigin ? "Distance" : "Plus récents"}</option>
              {searchMode === "semantique" && <option value="distance">{hasOrigin ? "Distance" : "Ordre par défaut"}</option>}
              <option value="recent">Plus récents</option>
              <option value="prix">Prix total</option>
              <option value="prix_t">Prix à la tonne</option>
            </select>
          </label>
          <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            Fiche technique
            <select className={sel} value={sp.get("score") ?? ""} onChange={(e) => push({ score: e.target.value })}>
              <option value="">Toutes les fiches</option>
              <option value="40">Renseignée à 40 % et plus</option>
              <option value="70">Fiche complète (70 % et plus)</option>
            </select>
          </label>
          <label className="flex min-h-11 items-center gap-2 self-end text-sm font-medium">
            <input type="checkbox" className="h-5 w-5 accent-[var(--accent)]" checked={sp.get("certif") === "1"} onChange={(e) => push({ certif: e.target.checked ? "1" : null })} />
            Certificat joint
          </label>
          {requirements.length > 0 && (
            <label className="flex flex-col gap-1 text-xs font-semibold text-text-2">
              Pour vous (cahier des charges)
              <select className={sel} value={sp.get("besoin") ?? ""} onChange={(e) => push({ besoin: e.target.value })}>
                <option value="">—</option>
                {requirements.map((r) => <option key={r.id} value={r.id}>{r.name}</option>)}
              </select>
            </label>
          )}
          {facets.length > 0 && (
            <fieldset className="col-span-full grid gap-3 rounded-xl border border-line p-3 sm:grid-cols-2 lg:grid-cols-4">
              <legend className="px-1 text-xs font-semibold text-text-2">Spécifications</legend>
              {facets.map((f) =>
                ["range", "number", "percent"].includes(f.type) ? (
                  <div key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-text-2">
                    <span>{f.label}{f.unit ? ` (${f.unit})` : f.type === "percent" ? " (%)" : ""}</span>
                    <span className="flex gap-2">
                      <input aria-label={`${f.label} minimum`} placeholder="min" inputMode="decimal" className={`${sel} w-full`} defaultValue={sp.get(`f_${f.key}_min`) ?? ""} onChange={(e) => debounced({ [`f_${f.key}_min`]: e.target.value.replace(",", ".") })} />
                      <input aria-label={`${f.label} maximum`} placeholder="max" inputMode="decimal" className={`${sel} w-full`} defaultValue={sp.get(`f_${f.key}_max`) ?? ""} onChange={(e) => debounced({ [`f_${f.key}_max`]: e.target.value.replace(",", ".") })} />
                    </span>
                  </div>
                ) : f.options.length > 0 ? (
                  <label key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-text-2">
                    {f.label}
                    <select className={sel} value={sp.get(`f_${f.key}`) ?? ""} onChange={(e) => push({ [`f_${f.key}`]: e.target.value })}>
                      <option value="">Tous</option>
                      {f.options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
                    </select>
                  </label>
                ) : (
                  <label key={f.key} className="flex flex-col gap-1 text-xs font-semibold text-text-2">
                    {f.label}
                    <input className={sel} placeholder="Ex. S235, 6060, 304L" defaultValue={sp.get(`f_${f.key}`) ?? ""} onChange={(e) => debounced({ [`f_${f.key}`]: e.target.value })} />
                  </label>
                ),
              )}
            </fieldset>
          )}
          <div className="flex flex-col gap-1 text-xs font-semibold text-text-2">
            <label htmlFor="dist">
              Distance : <span className="tabular text-text-1">{hasOrigin ? `${dist} km` : "connectez-vous"}</span>
            </label>
            <input
              id="dist"
              type="range"
              min={10}
              max={100}
              step={5}
              list="dist-marks"
              disabled={!hasOrigin}
              value={dist}
              onChange={(e) => {
                const v = Number(e.target.value);
                const snapped = DIST.reduce((a, b) => (Math.abs(b - v) < 4 ? b : a), v);
                setDist(snapped);
                debounced({ distance: String(snapped) });
              }}
              className="h-11 accent-[var(--accent)]"
            />
            <datalist id="dist-marks">
              {DIST.map((d) => (
                <option key={d} value={d} />
              ))}
            </datalist>
          </div>
        </div>
      )}

      <p id="search-mode" className="mt-2 flex items-center gap-1.5 text-xs text-text-2" data-testid="search-mode" data-mode={searchMode ?? ""}>
        {searchMode === "semantique" ? (
          <>
            <Sparkles aria-hidden className="h-3.5 w-3.5 text-accent" /> Recherche intelligente : les lots sont classés selon le sens de votre recherche, pas seulement les mots.
          </>
        ) : searchMode === "mots-cles" ? (
          "Recherche par mots-clés (la recherche intelligente se prépare, réessayez dans quelques secondes)."
        ) : (
          <span className="sr-only">Décrivez un usage ou une matière : la recherche comprend le sens de la demande.</span>
        )}
      </p>
      {active.length > 0 && (
        <div className="mt-2 flex flex-wrap gap-1.5">
          {active.map(([k, label]) => (
            <button key={k} type="button" onClick={() => (k === "q" ? (setQ(""), push({ q: null })) : push({ [k]: null }))} className="rise inline-flex min-h-8 items-center gap-1 rounded-full bg-bg-3 px-2.5 text-xs font-semibold hover:bg-line" aria-label={`Retirer le filtre ${label}`}>
              {label} <X className="h-3.5 w-3.5" aria-hidden />
            </button>
          ))}
          <button type="button" onClick={() => (setQ(""), start(() => router.replace(path, { scroll: false })))} className="min-h-8 px-2 text-xs font-semibold text-accent">
            Tout effacer
          </button>
        </div>
      )}
    </div>
  );
}
