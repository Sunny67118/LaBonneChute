import { CircleCheck, CircleAlert, CircleX, CircleHelp } from "lucide-react";
import clsx from "clsx";
import { fmtQty } from "@/lib/forecast/coverage";

export type VerdictLevel = "ok" | "watch" | "risk" | "unknown";

/** Niveau du feu : vert au-dessus de la cible, orange jusqu'à 0,7 × … voir verdictLevel. */
export function verdictLevel(probability: number | null | undefined, target: number, hasSources: boolean): VerdictLevel {
  if (!hasSources || probability == null) return "unknown";
  if (probability >= target) return "ok";
  if (probability >= 0.5) return "watch";
  return "risk";
}

const chances = (p: number) => {
  const n = Math.round(p * 10);
  return n >= 10 ? "plus de 9 chances sur 10" : n <= 0 ? "moins de 1 chance sur 10" : `environ ${n} chance${n > 1 ? "s" : ""} sur 10`;
};

/** Phrase unique du verdict (lisible en 5 secondes). */
export function verdictSentence(level: VerdictLevel, p: { probability?: number; qtyKg: number; periodWeeks: number; horizon: number; shortfallKg?: number }) {
  const need = `${fmtQty(p.qtyKg)} toutes les ${p.periodWeeks} semaine${p.periodWeeks > 1 ? "s" : ""}`;
  switch (level) {
    case "ok":
      return `Vous êtes couvert : ${chances(p.probability!)} de recevoir vos ${need} sur les ${p.horizon} prochaines semaines.`;
    case "watch":
      return `À surveiller : ${chances(p.probability!)} de couvrir vos ${need}${p.shortfallKg ? ` ; il pourrait manquer ${fmtQty(p.shortfallKg)}` : ""}.`;
    case "risk":
      return `Risque de manque : ${chances(p.probability!)} seulement de couvrir vos ${need}${p.shortfallKg ? ` ; prévoyez environ ${fmtQty(p.shortfallKg)} d'une autre provenance` : ""}.`;
    default:
      return "Pas encore de verdict : choisissez au moins une source régulière pour estimer votre couverture.";
  }
}

const STYLE: Record<VerdictLevel, { Icon: typeof CircleCheck; label: string; cls: string; dot: number }> = {
  ok: { Icon: CircleCheck, label: "Couvert", cls: "border-success/40 bg-success/10 text-success", dot: 2 },
  watch: { Icon: CircleAlert, label: "À surveiller", cls: "border-warning/50 bg-warning/10 text-warning", dot: 1 },
  risk: { Icon: CircleX, label: "Risque de manque", cls: "border-danger/40 bg-danger/10 text-danger", dot: 0 },
  unknown: { Icon: CircleHelp, label: "À compléter", cls: "border-line bg-bg-2 text-text-2", dot: -1 },
};

/** Feu tricolore + icône + texte : la couleur n'est jamais le seul porteur de l'information. */
export function TrafficLight({ level, size = "md" }: { level: VerdictLevel; size?: "sm" | "md" }) {
  const s = STYLE[level];
  const colors = ["bg-danger", "bg-warning", "bg-success"];
  return (
    <span className={clsx("inline-flex items-center gap-2 rounded-full border px-2.5 py-1 font-semibold", s.cls, size === "sm" ? "text-xs" : "text-sm")}>
      <span aria-hidden className="inline-flex gap-0.5">
        {colors.map((c, i) => <span key={c} className={clsx("rounded-full", size === "sm" ? "h-1.5 w-1.5" : "h-2 w-2", i === s.dot ? c : "bg-current opacity-20")} />)}
      </span>
      <s.Icon aria-hidden className={size === "sm" ? "h-3.5 w-3.5" : "h-4 w-4"} />
      {s.label}
    </span>
  );
}

export function Verdict({ level, sentence, demo }: { level: VerdictLevel; sentence: string; demo?: boolean }) {
  return (
    <div id="verdict" role="status" className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <TrafficLight level={level} />
        {demo && <span className="rounded-full border border-warning/50 bg-warning/10 px-2 py-0.5 text-xs font-semibold">Données de démonstration</span>}
      </div>
      <p className="font-display text-xl font-semibold leading-snug md:text-2xl">{sentence}</p>
    </div>
  );
}
