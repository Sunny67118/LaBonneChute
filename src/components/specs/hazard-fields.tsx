/** Questions de non-dangerosité (K7) pour un formulaire de publication côté serveur. */
import Link from "next/link";
import { ShieldAlert } from "lucide-react";

export function HazardFields({ questions }: { questions: { code: string; question: string }[] }) {
  return (
    <fieldset className="flex flex-col gap-2 rounded-xl border border-line p-3 text-sm">
      <legend className="flex items-center gap-1.5 px-1 font-semibold">
        <ShieldAlert aria-hidden className="h-4 w-4 text-accent" /> Lot non dangereux
      </legend>
      {questions.map((h) => (
        <div key={h.code} className="flex flex-col gap-1">
          <span>{h.question}</span>
          <span className="flex gap-3">
            <label className="flex items-center gap-1.5"><input type="radio" name={`hazard_${h.code}`} value="non" defaultChecked className="h-4 w-4 accent-[var(--accent)]" /> Non</label>
            <label className="flex items-center gap-1.5"><input type="radio" name={`hazard_${h.code}`} value="oui" className="h-4 w-4 accent-[var(--accent)]" /> Oui</label>
          </span>
        </div>
      ))}
      <label className="mt-1 flex items-start gap-2 font-semibold">
        <input type="checkbox" name="non_dangerous" value="1" required className="mt-0.5 h-5 w-5 accent-[var(--accent)]" />
        Je déclare que ce lot ne contient pas de déchet dangereux.
      </label>
      <p className="text-xs text-text-3">
        Une réponse « Oui » bloque la publication (plateforme réservée aux lots non dangereux). <Link className="underline" href="/legal/cgu">Avertissement déchet / sous-produit</Link>.
      </p>
    </fieldset>
  );
}
