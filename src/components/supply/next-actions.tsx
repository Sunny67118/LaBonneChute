import Link from "next/link";
import { ArrowRight } from "lucide-react";
import clsx from "clsx";
import type { Recommendation } from "@/lib/forecast/coverage";

export interface NextAction {
  label: string;
  detail?: string;
  href: string;
}

/**
 * « Que faire maintenant ? » (N3) : 1 à 3 actions concrètes, la première est l'action principale de l'écran.
 * Dérivées des recommandations du calcul de couverture ; jamais plus de 3.
 */
export function nextActions(o: { recommendations: Recommendation[]; hasSources: boolean; candidates: number; material: string }): NextAction[] {
  if (!o.hasSources)
    return [
      o.candidates > 0
        ? { label: "Choisir une source régulière", detail: `${o.candidates} source(s) compatible(s) près de chez vous.`, href: "#sources-compatibles" }
        : { label: "Voir les lots disponibles", detail: "Aucune source régulière pour l'instant : vous serez prévenu dès qu'une apparaît.", href: `/catalogue?matiere=${o.material}` },
    ];
  const out: NextAction[] = [];
  for (const r of o.recommendations) {
    if (r.kind === "acheter_neuf") out.push({ label: "Prévoir une commande complémentaire", detail: r.text, href: `/catalogue?matiere=${o.material}` });
    if (r.kind === "deuxieme_source" || r.kind === "dependance") {
      if (!out.some((a) => a.href === "#sources-compatibles")) out.push({ label: "Ajouter une deuxième source", detail: r.text, href: "#sources-compatibles" });
    }
    if (r.kind === "surveiller") out.push({ label: "Regarder le calendrier des dépôts", detail: r.text, href: "#mes-sources" });
    if (r.kind === "ok") out.push({ label: "Rien à faire pour l'instant", detail: "Nous vous prévenons si la situation change (alertes activées).", href: "#mes-sources" });
  }
  return out.slice(0, 3);
}

export function NextActions({ actions }: { actions: NextAction[] }) {
  return (
    <div id="que-faire" className="flex flex-col gap-2">
      <h2 className="text-sm font-semibold uppercase tracking-wide text-text-2">Que faire maintenant ?</h2>
      <ol className="flex flex-col gap-2">
        {actions.map((a, i) => (
          <li key={a.label}>
            <Link
              href={a.href}
              className={clsx(
                "group flex items-center gap-3 rounded-xl border p-3 text-sm transition-colors",
                i === 0 ? "border-accent bg-accent text-on-accent hover:opacity-95" : "border-line hover:border-line-strong",
              )}
            >
              <span className="flex-1">
                <span className="block font-semibold">{a.label}</span>
                {a.detail && <span className={clsx("block", i === 0 ? "opacity-90" : "text-text-2")}>{a.detail}</span>}
              </span>
              <ArrowRight aria-hidden className="h-4 w-4 shrink-0 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none" />
            </Link>
          </li>
        ))}
      </ol>
    </div>
  );
}
