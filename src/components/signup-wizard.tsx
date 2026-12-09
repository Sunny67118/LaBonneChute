"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { ArrowLeft, ArrowRight, Repeat, ShoppingCart, Store } from "lucide-react";
import { Button, Field, Input, Stepper } from "./ui";
import { OrgFields } from "./org-fields";

type Mode = "vendre" | "acheter" | "les-deux";
const STEPS = ["Vous", "Entreprise", "Activité", "Confirmation"];
const MODES: { v: Mode; title: string; body: string; icon: typeof Store; cls: string }[] = [
  { v: "vendre", title: "Vendre", body: "Je vends mes chutes au lieu de les céder au ferrailleur.", icon: Store, cls: "[--accent:var(--accent-sell)]" },
  { v: "acheter", title: "Acheter", body: "Je cherche de la matière à prix réduit près de chez moi.", icon: ShoppingCart, cls: "[--accent:var(--accent-buy)]" },
  { v: "les-deux", title: "Les deux", body: "Je vends certaines matières et j'en achète d'autres.", icon: Repeat, cls: "" },
];

/**
 * Inscription en 4 étapes dans un seul formulaire (les étapes inactives sont masquées,
 * le contrat avec signupAction est inchangé : can_sell / can_buy en cases « on »).
 */
export function SignupWizard({ action, initialMode }: { action: (fd: FormData) => void; initialMode?: Mode }) {
  const [step, setStep] = useState(0);
  const [mode, setMode] = useState<Mode>(initialMode ?? "vendre");
  const [orgName, setOrgName] = useState("");
  const formRef = useRef<HTMLFormElement>(null);

  /** Valide les champs requis de l'étape courante avant d'avancer (messages natifs du navigateur). */
  function next() {
    const section = formRef.current?.querySelector<HTMLElement>(`[data-step="${step}"]`);
    const fields = Array.from(section?.querySelectorAll<HTMLInputElement>("input, select, textarea") ?? []);
    for (const f of fields) if (!f.checkValidity()) return f.reportValidity();
    if (step === 1) setOrgName((document.getElementById("org_name") as HTMLInputElement | null)?.value ?? "");
    setStep(Math.min(3, step + 1));
  }

  const sell = mode !== "acheter";
  const buy = mode !== "vendre";
  return (
    <form ref={formRef} action={action} className="flex flex-col gap-6" noValidate={false}>
      <Stepper steps={STEPS} current={step} />
      {sell && <input type="hidden" name="can_sell" value="on" />}
      {buy && <input type="hidden" name="can_buy" value="on" />}

      <section data-step={0} hidden={step !== 0} className="flex flex-col gap-4">
        <Field label="Nom et prénom" htmlFor="full_name"><Input id="full_name" name="full_name" required autoComplete="name" /></Field>
        <Field label="E-mail professionnel" htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="email" /></Field>
        <Field label="Mot de passe (12 caractères min.)" htmlFor="password"><Input id="password" name="password" type="password" minLength={12} required autoComplete="new-password" /></Field>
      </section>

      <section data-step={1} hidden={step !== 1}>
        <OrgFields withMode={false} onFound={setOrgName} />
      </section>

      <section data-step={2} hidden={step !== 2}>
        <fieldset>
          <legend className="mb-3 font-semibold">Vous souhaitez…</legend>
          <div className="grid gap-3 sm:grid-cols-3" role="radiogroup">
            {MODES.map((m) => (
              <button
                key={m.v}
                type="button"
                role="radio"
                aria-checked={mode === m.v}
                onClick={() => setMode(m.v)}
                className={clsx(
                  "lift flex flex-col items-start gap-2 rounded-2xl border p-4 text-left transition-colors",
                  m.cls,
                  mode === m.v ? "border-accent bg-accent/10" : "border-line bg-bg-1 hover:border-line-strong",
                )}
              >
                <span className={clsx("grid h-10 w-10 place-items-center rounded-xl", mode === m.v ? "bg-accent text-on-accent" : "bg-bg-3 text-text-2")}>
                  <m.icon aria-hidden className="h-5 w-5" />
                </span>
                <span className="font-display text-lg font-semibold">{m.title}</span>
                <span className="text-sm text-text-2">{m.body}</span>
              </button>
            ))}
          </div>
          <p className="mt-3 text-xs text-text-3">Vous pourrez activer l&apos;autre espace à tout moment, en un clic.</p>
        </fieldset>
      </section>

      <section data-step={3} hidden={step !== 3} className="flex flex-col gap-4">
        <div className="rounded-2xl border border-line bg-bg-1 p-4 text-sm">
          <p className="text-text-2">Vous créez le compte de</p>
          <p className="font-display text-xl font-semibold">{orgName || "votre entreprise"}</p>
          <p className="mt-1 text-text-2">Espace{sell && buy ? "s" : ""} : <strong>{sell && buy ? "Vendre et Acheter" : sell ? "Vendre" : "Acheter"}</strong></p>
        </div>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="cgu" required className="mt-1 h-5 w-5" />
          <span>J&apos;accepte les <Link className="underline" href="/legal/cgu" target="_blank">CGU/CGV</Link> (dont l&apos;interdiction de contourner la plateforme) et la <Link className="underline" href="/legal/confidentialite" target="_blank">politique de confidentialité</Link>.</span>
        </label>
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" name="consent_ai" className="mt-1 h-5 w-5" />
          <span>J&apos;accepte que mes photos et corrections servent à améliorer la reconnaissance automatique (facultatif).</span>
        </label>
        <Button type="submit">Créer mon compte</Button>
      </section>

      <div className="flex items-center justify-between">
        {step > 0 ? (
          <Button type="button" variant="ghost" onClick={() => setStep(step - 1)}><ArrowLeft aria-hidden className="h-4 w-4" /> Retour</Button>
        ) : <span />}
        {step < 3 && <Button type="button" onClick={next}>Continuer <ArrowRight aria-hidden className="h-4 w-4" /></Button>}
      </div>
    </form>
  );
}
