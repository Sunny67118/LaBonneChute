"use client";
import { useActionState, useEffect, useRef } from "react";
import { useRouter } from "next/navigation";
import { Check, Loader2, Lock, X } from "lucide-react";
import { Button } from "@/components/ui";
import { inlineChangePlanAction } from "@/app/actions/misc";

/**
 * « Passer à Volume / Connecté » sans quitter « Déclarer » : tiroir latéral, changement immédiat,
 * puis rafraîchissement des données serveur → l'utilisateur reste sur le même onglet, déverrouillé.
 */
export function UpgradeDrawer({ plan, planLabel, priceLabel, features, canChange, effect, cta }: { plan: "volume" | "connecte"; planLabel: string; priceLabel: string; features: string[]; canChange: boolean; effect?: string; cta?: string }) {
  const dlg = useRef<HTMLDialogElement>(null);
  const router = useRouter();
  const [state, action, pending] = useActionState(inlineChangePlanAction, null);
  useEffect(() => {
    if (state?.reauth) {
      window.location.assign(`/reauth?next=${encodeURIComponent(window.location.pathname + window.location.search)}`);
      return;
    }
    if (!state?.ok) return;
    if (state.url) window.location.assign(state.url); // Stripe Checkout
    else {
      dlg.current?.close();
      router.refresh();
    }
  }, [state, router]);
  return (
    <>
      <Button type="button" onClick={() => dlg.current?.showModal()}>{cta ?? `Passer à ${planLabel}`}</Button>
      <dialog
        ref={dlg}
        aria-labelledby={`up-${plan}`}
        className="ml-auto mr-0 h-dvh max-h-none w-[min(100vw,26rem)] border-l border-line bg-bg-2 p-0 text-text-1 backdrop:bg-black/60 open:animate-[fade-in_.2s_ease-out]"
      >
        <div className="flex h-full flex-col gap-5 p-6">
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-xs font-semibold uppercase tracking-wider text-accent">Changer de formule</p>
              <h2 id={`up-${plan}`} className="font-display text-2xl font-bold">{planLabel}</h2>
              <p className="text-sm text-text-2">{priceLabel}</p>
            </div>
            <button type="button" className="grid h-10 w-10 place-items-center rounded-lg hover:bg-bg-3" aria-label="Fermer" onClick={() => dlg.current?.close()}>
              <X aria-hidden className="h-5 w-5" />
            </button>
          </div>
          <ul className="flex flex-col gap-2 text-sm">
            {features.map((f) => (
              <li key={f} className="flex items-start gap-2"><Check aria-hidden className="mt-0.5 h-4 w-4 shrink-0 text-success" /> {f}</li>
            ))}
          </ul>
          {effect ? <p className="text-sm text-text-2">{effect}</p> : <p className="text-sm text-text-2">Effet immédiat : l&apos;onglet se déverrouille et vos <strong>prochaines</strong> ventes passent à 0 % de commission vendeur. Les ventes déjà engagées gardent leurs conditions.</p>}
          {state && !state.ok && <p role="alert" className="rounded-lg border border-danger/40 bg-danger/10 p-3 text-sm">{state.message}</p>}
          <form action={action} className="mt-auto">
            <input type="hidden" name="plan" value={plan} />
            <Button className="w-full" disabled={pending || !canChange}>
              {pending ? <Loader2 aria-hidden className="h-4 w-4 animate-spin" /> : <Lock aria-hidden className="h-4 w-4" />}
              {canChange ? `Activer ${planLabel}` : "Réservé au propriétaire du compte"}
            </Button>
          </form>
        </div>
      </dialog>
    </>
  );
}
