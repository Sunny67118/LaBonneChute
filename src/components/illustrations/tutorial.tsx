import type { ComponentType, ReactNode } from "react";
import type { IllusProps } from "./primitives";

export interface TutorialStep {
  title: string;
  text: ReactNode;
  Illustration: ComponentType<IllusProps>;
}

/**
 * Tutoriel illustré (P4) : étapes numérotées, une illustration par étape (décorative : le texte porte l'information).
 * `compact` : une colonne (panneau latéral de « Déclarer »).
 */
export function IllustratedTutorial({ steps, compact = false, headingLevel = 3 }: { steps: TutorialStep[]; compact?: boolean; headingLevel?: 2 | 3 | 4 }) {
  const H = `h${headingLevel}` as "h3";
  return (
    <ol className={compact ? "flex flex-col gap-4" : "grid gap-4 md:grid-cols-3"}>
      {steps.map((s, i) => (
        <li key={s.title} className={compact ? "flex gap-3" : "flex flex-col gap-3 rounded-2xl border border-line bg-bg-2 p-4"}>
          <s.Illustration className={compact ? "h-auto w-28 shrink-0" : "h-auto w-full"} />
          <div>
            <H className="font-semibold"><span className="mr-2 inline-grid h-6 w-6 place-items-center rounded-full bg-accent text-xs font-bold text-on-accent">{i + 1}</span>{s.title}</H>
            <div className="mt-1 text-sm text-text-2">{s.text}</div>
          </div>
        </li>
      ))}
    </ol>
  );
}
