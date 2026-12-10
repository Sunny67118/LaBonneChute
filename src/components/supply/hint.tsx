import Link from "next/link";
import { randomUUID } from "node:crypto";
import { glossaryTerm } from "@/server/glossary";

/**
 * Bulle « ? » (N3) : définition courte tirée du glossaire, lien vers la page complète.
 * API native `popover` (sans JavaScript, Échap ferme, clic à l'extérieur ferme) ; uniquement des éléments
 * « phrasing » : la bulle peut être placée dans un titre ou un paragraphe sans HTML invalide.
 */
export async function Hint({ slug, label }: { slug: string; label?: string }) {
  const t = await glossaryTerm(slug);
  if (!t) return null;
  const id = `hint-${slug}-${randomUUID().slice(0, 8)}`;
  return (
    <>
      <button
        type="button"
        popoverTarget={id}
        aria-label={`Qu'est-ce que « ${label ?? t.term} » ?`}
        className="ml-1 inline-grid h-5 w-5 place-items-center rounded-full border border-line align-middle text-[11px] font-bold text-text-2 hover:border-line-strong hover:text-text-1"
      >
        ?
      </button>
      <span id={id} popover="auto" role="note" className="m-auto w-72 max-w-[90vw] rounded-xl border border-line bg-bg-2 p-4 text-left text-sm font-normal leading-relaxed text-text-1 shadow-xl backdrop:bg-black/20">
        <strong className="block">{t.term}</strong>
        <span className="mt-1 block text-text-2">{t.definition}</span>
        <Link href={`/aide/glossaire#${t.slug}`} className="mt-2 block underline">Voir le glossaire</Link>
      </span>
    </>
  );
}
