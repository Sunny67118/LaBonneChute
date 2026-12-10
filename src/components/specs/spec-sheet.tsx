"use client";
/** Fiche technique en onglets (acheteur et aperçu vendeur). Chaque donnée affiche sa provenance. */
import { useState } from "react";
import clsx from "clsx";
import { CheckCircle2, CircleHelp, FileText, XCircle } from "lucide-react";
import { SECTIONS, VERDICT_LABELS, formatSpecValue, isFilled, type CompatResult, type FieldDef, type ProvenanceMap, type SpecLabel, type Specs } from "@/lib/specs";
import { ProvenanceBadge, SpecLabelBadge } from "./spec-bits";

export interface SheetDoc {
  id: string;
  kind: string;
  label: string;
  filename: string;
  url: string | null;
  demo?: boolean;
}

export function SpecSheet({
  defs,
  specs,
  provenance,
  score,
  label,
  version,
  limited,
  docs = [],
  qa = [],
  compat,
  pdfUrl,
}: {
  defs: FieldDef[];
  specs: Specs;
  provenance: ProvenanceMap;
  score: number;
  label: SpecLabel;
  version?: number;
  limited?: boolean;
  docs?: SheetDoc[];
  qa?: { q: string; a: string }[];
  compat?: { name: string; result: CompatResult } | null;
  pdfUrl?: string;
}) {
  const sections = SECTIONS.filter((s) => defs.some((d) => d.section === s.code) || (s.code === "tracabilite" && docs.length) || (s.code === "compatibilite" && (compat || qa.length)));
  const [tab, setTab] = useState(sections[0]?.code ?? "identification");
  const fields = defs.filter((d) => d.section === tab);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <SpecLabelBadge label={label} score={score} />
        {version != null && version > 0 && <span className="text-xs text-text-3">Version {version} de la fiche</span>}
        {pdfUrl && (
          <a href={pdfUrl} className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-[10px] border border-line px-3 text-sm font-medium hover:bg-bg-3">
            <FileText aria-hidden className="h-4 w-4" /> Fiche technique PDF
          </a>
        )}
      </div>
      {limited && <p className="rounded-lg bg-warning/10 p-2 text-sm text-warning">Fiche incomplète — informations limitées.</p>}
      <div role="tablist" aria-label="Sections de la fiche technique" className="flex gap-1 overflow-x-auto border-b border-line">
        {sections.map((s) => (
          <button
            key={s.code}
            role="tab"
            type="button"
            id={`tab-${s.code}`}
            aria-selected={tab === s.code}
            aria-controls={`panel-${s.code}`}
            onClick={() => setTab(s.code)}
            className={clsx("min-h-11 shrink-0 border-b-2 px-3 text-sm", tab === s.code ? "border-accent font-semibold text-text-1" : "border-transparent text-text-2 hover:text-text-1")}
          >
            {s.label}
          </button>
        ))}
      </div>
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`} className="flex flex-col gap-3">
        {fields.length > 0 && (
          <dl className="grid gap-x-8 gap-y-2.5 text-sm sm:grid-cols-2">
            {fields.map((d) => {
              const v = specs[d.key];
              const filled = isFilled(v);
              return (
                <div key={d.key} className={clsx("flex flex-col gap-0.5 border-b border-line/60 pb-2", d.type === "composition" && "sm:col-span-2")}>
                  <dt className="text-xs uppercase tracking-wide text-text-3">{d.label_fr}</dt>
                  <dd className={clsx("tabular flex flex-wrap items-center gap-2", !filled && "text-text-3")}>
                    {formatSpecValue(d, v)}
                    {filled && d.sensitive && provenance[d.key] && <ProvenanceBadge p={provenance[d.key]} />}
                  </dd>
                  {filled && provenance[d.key] === "normatif" && <p className="text-[11px] text-warning">Valeur normative, non mesurée sur ce lot.</p>}
                </div>
              );
            })}
          </dl>
        )}
        {tab === "tracabilite" && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Documents joints</h3>
            {docs.length === 0 ? (
              <p className="text-sm text-text-3">Aucun document joint.</p>
            ) : (
              <ul className="flex flex-col gap-1.5">
                {docs.map((d) => (
                  <li key={d.id} className="flex flex-wrap items-center gap-2 text-sm">
                    <FileText aria-hidden className="h-4 w-4 text-text-2" />
                    <span className="font-medium">{d.label}</span>
                    {d.demo && <span className="rounded bg-warning/15 px-1.5 text-[11px] font-semibold text-warning">Document de démonstration</span>}
                    {d.url ? (
                      <a className="text-accent underline" href={d.url} rel="noopener">Télécharger</a>
                    ) : (
                      <span className="text-xs text-text-3">Téléchargeable après connexion</span>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        )}
        {tab === "compatibilite" && compat && (
          <div className="rounded-xl border border-line p-3">
            <p className="mb-2 text-sm">
              Compatibilité avec votre cahier des charges « {compat.name} » : <VerdictBadge v={compat.result.verdict} />
            </p>
            <ul className="flex flex-col gap-1 text-sm">
              {compat.result.criteria.map((c, i) => (
                <li key={i} className="flex items-start gap-2">
                  {c.status === "ok" ? <CheckCircle2 aria-hidden className="mt-0.5 h-4 w-4 text-success" /> : c.status === "ko" ? <XCircle aria-hidden className="mt-0.5 h-4 w-4 text-danger" /> : <CircleHelp aria-hidden className="mt-0.5 h-4 w-4 text-warning" />}
                  <span>
                    <span className="sr-only">{c.status === "ok" ? "Conforme : " : c.status === "ko" ? "Non conforme : " : "À vérifier : "}</span>
                    {c.reason}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        )}
        {tab === "compatibilite" && qa.length > 0 && (
          <div className="flex flex-col gap-2">
            <h3 className="text-sm font-semibold">Questions et réponses du vendeur</h3>
            {qa.map((x, i) => (
              <div key={i} className="rounded-lg bg-bg-1 p-2 text-sm">
                <p className="font-medium">{x.q}</p>
                <p className="text-text-2">{x.a}</p>
              </div>
            ))}
          </div>
        )}
        <p className="text-[11px] text-text-3">Informations fournies par le vendeur, sous sa responsabilité. La fiche est figée au moment de l&apos;achat et sert de référence en cas de litige de conformité.</p>
      </div>
    </div>
  );
}

export function VerdictBadge({ v }: { v: CompatResult["verdict"] }) {
  const Icon = v === "conforme" ? CheckCircle2 : v === "non_conforme" ? XCircle : CircleHelp;
  return (
    <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold", v === "conforme" ? "bg-success/15 text-success" : v === "non_conforme" ? "bg-danger/12 text-danger" : "bg-warning/15 text-warning")}>
      <Icon aria-hidden className="h-3.5 w-3.5" /> {VERDICT_LABELS[v]}
    </span>
  );
}
