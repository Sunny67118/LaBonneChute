"use client";
import { useRef } from "react";
import { AlertTriangle, CalendarClock } from "lucide-react";
import { Button } from "@/components/ui";
import { changePlanAction } from "@/app/actions/misc";

/**
 * Bouton de changement de formule. Montée : envoi direct (effet immédiat).
 * Descente : confirmation AVANT envoi, avec la date d'effet et la liste de ce qui sera suspendu.
 */
export function PlanChangeButton({ plan, label, downgrade, lost, effectiveDateLabel, currentLabel, firstFree }: {
  plan: string;
  label: string;
  downgrade: boolean;
  lost: string[];
  effectiveDateLabel: string;
  currentLabel: string;
  firstFree?: boolean;
}) {
  const dlg = useRef<HTMLDialogElement>(null);
  const text = downgrade ? (plan === "essentiel" ? "Revenir à Essentiel" : `Passer à ${label}`) : `Passer à ${label}${firstFree ? " (1er mois offert)" : ""}`;
  if (!downgrade)
    return (
      <form action={changePlanAction}>
        <input type="hidden" name="plan" value={plan} />
        <Button className="w-full">{text}</Button>
      </form>
    );
  return (
    <>
      <Button type="button" variant="secondary" className="w-full" onClick={() => dlg.current?.showModal()}>{text}</Button>
      <dialog ref={dlg} aria-labelledby={`dl-${plan}`} className="m-auto w-[min(92vw,30rem)] rounded-2xl border border-line bg-bg-2 p-0 text-text-1 backdrop:bg-black/60">
        <form action={changePlanAction} className="flex flex-col gap-4 p-6">
          <input type="hidden" name="plan" value={plan} />
          <h2 id={`dl-${plan}`} className="font-display text-lg font-bold">Passer à {label} ?</h2>
          <p className="flex items-start gap-2 text-sm">
            <CalendarClock aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-accent" />
            <span>Vous gardez <strong>{currentLabel}</strong> jusqu&apos;au <strong>{effectiveDateLabel}</strong> (fin de la période déjà payée). Vous pourrez annuler ce changement d&apos;ici là.</span>
          </p>
          {lost.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning/10 p-3 text-sm">
              <p className="flex items-center gap-2 font-semibold"><AlertTriangle aria-hidden className="h-4 w-4 text-warning" /> Seront suspendus à cette date :</p>
              <ul className="mt-1 list-disc pl-6 text-text-2">
                {lost.map((l) => <li key={l}>{l}</li>)}
              </ul>
              <p className="mt-2 text-text-2">Rien n&apos;est supprimé : clés API désactivées, webhooks en pause, imports et lots conservés. Tout se réactive si vous revenez à {currentLabel}.</p>
            </div>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => dlg.current?.close()}>Garder {currentLabel}</Button>
            <Button>Confirmer le changement</Button>
          </div>
        </form>
      </dialog>
    </>
  );
}
