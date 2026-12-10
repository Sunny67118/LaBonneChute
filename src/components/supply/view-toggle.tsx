import clsx from "clsx";
import { setApproViewAction } from "@/app/actions/flows";
import type { ApproView } from "@/lib/appro-view";

/** Bascule Simple / Détaillé (N3), mémorisée (cookie) ; fonctionne sans JavaScript. */
export function ViewToggle({ mode, back }: { mode: ApproView; back: string }) {
  return (
    <div role="group" className="inline-flex rounded-xl border border-line p-0.5 text-sm" aria-label="Niveau de détail">
      {(["simple", "detaille"] as const).map((m) => (
        <form key={m} action={setApproViewAction}>
          <input type="hidden" name="back" value={back} />
          <input type="hidden" name="mode" value={m} />
          <button aria-pressed={mode === m} className={clsx("rounded-lg px-3 py-1.5 font-medium", mode === m ? "bg-bg-3 text-text-1" : "text-text-2 hover:text-text-1")}>
            {m === "simple" ? "Simple" : "Détaillé"}
          </button>
        </form>
      ))}
    </div>
  );
}
