/** Petits éléments d'affichage de la fiche (utilisables côté serveur et client : aucun état). */
import clsx from "clsx";
import { BadgeCheck, CircleHelp, FileCheck2, FlaskConical, Info, ScanText, Sparkles, UserPen, BookOpen } from "lucide-react";
import { PROVENANCES, SPEC_LABELS, type Provenance, type SpecLabel } from "@/lib/specs";

const ICONS: Record<Provenance, typeof Info> = {
  certificat: FileCheck2,
  analyse: FlaskConical,
  marquage: ScanText,
  declare: UserPen,
  normatif: BookOpen,
  ia: Sparkles,
  inconnu: CircleHelp,
};

/** Provenance d'une donnée : icône + libellé (jamais la couleur seule), explication en infobulle. */
export function ProvenanceBadge({ p, compact = false }: { p: Provenance; compact?: boolean }) {
  const meta = PROVENANCES[p];
  const Icon = ICONS[p];
  return (
    <span
      title={`${meta.label} — confiance ${meta.confidence}. ${meta.help}`}
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px] font-medium",
        meta.confidence === "haute" ? "border-success/40 text-success" : meta.confidence === "moyenne" ? "border-line text-text-2" : "border-warning/50 text-warning",
      )}
    >
      <Icon aria-hidden className="h-3 w-3" />
      {compact ? <span className="sr-only">{meta.label}</span> : meta.label}
    </span>
  );
}

/** Étiquette de la fiche : base / complète / certifiée. */
export function SpecLabelBadge({ label, score, className }: { label: SpecLabel; score?: number; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold",
        label === "certifiee" ? "bg-success/15 text-success" : label === "complete" ? "bg-accent/12 text-accent" : "bg-bg-3 text-text-2",
        className,
      )}
      title={score != null ? `Fiche renseignée à ${score} %` : undefined}
    >
      {label === "certifiee" ? <BadgeCheck aria-hidden className="h-3.5 w-3.5" /> : <Info aria-hidden className="h-3.5 w-3.5" />}
      {SPEC_LABELS[label]}
      {score != null && <span className="tabular font-normal">· {score} %</span>}
    </span>
  );
}

/** Jauge de complétude (se remplit ; respecte prefers-reduced-motion via la classe motion-safe). */
export function CompletenessGauge({ score, label }: { score: number; label: SpecLabel }) {
  return (
    <div className="flex items-center gap-3">
      <div className="relative h-2.5 flex-1 overflow-hidden rounded-full bg-bg-3" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={score} aria-label="Complétude de la fiche technique">
        <div
          className={clsx("h-full rounded-full motion-safe:transition-[width] motion-safe:duration-500", score >= 70 ? "bg-success" : score >= 40 ? "bg-accent" : "bg-warning")}
          style={{ width: `${score}%` }}
        />
        <span aria-hidden className="absolute top-0 h-full w-px bg-text-3" style={{ left: "70%" }} />
      </div>
      <span className="tabular w-12 text-right text-sm font-semibold">{score} %</span>
      <SpecLabelBadge label={label} />
    </div>
  );
}
