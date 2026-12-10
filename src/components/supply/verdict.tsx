import { CircleCheck, CircleAlert, CircleX, CircleHelp } from "lucide-react";
import clsx from "clsx";

export { verdictLevel, verdictSentence, type VerdictLevel } from "@/lib/forecast/verdict";
import type { VerdictLevel } from "@/lib/forecast/verdict";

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
