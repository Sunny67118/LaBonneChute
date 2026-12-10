import { PageHeader } from "@/components/ui";
import { ILLUSTRATIONS } from "@/components/illustrations";

export const metadata = { title: "Illustrations" };

/** Galerie des illustrations (P5) : rendu thémé et fichier statique correspondant. */
export default function Page() {
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Illustrations" subtitle="Dessinées pour La Bonne Chute : thémables (clair / sombre), sans logo, sans visage, sans emoji. Fichiers statiques dans /illustrations." />
      <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {ILLUSTRATIONS.map(({ slug, title, usage, Component }) => (
          <li key={slug} className="flex flex-col gap-2 rounded-2xl border border-line bg-bg-2 p-4">
            <Component className="h-auto w-full" title={title} />
            <p className="font-semibold">{title}</p>
            <p className="text-xs text-text-2">Utilisée : {usage} · <code>{slug}</code> · <a href={`/illustrations/${slug}.svg`} className="underline">SVG statique</a></p>
          </li>
        ))}
      </ul>
    </div>
  );
}
