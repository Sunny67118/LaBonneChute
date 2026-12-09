/* eslint-disable @next/next/no-img-element */
import { Card } from "@/components/ui";

export const metadata = { title: "Charte de marque", robots: { index: false, follow: false } };

const FILES = [
  { f: "logo_la_bonne_chute.svg", use: "Symbole noir — fonds clairs (thème clair, PDF, documents)", bg: "#ffffff" },
  { f: "logo_la_bonne_chute_white.svg", use: "Symbole blanc — fonds sombres (thème sombre). Même tracé, seul le remplissage change.", bg: "#0e1114" },
  { f: "logo_la_bonne_chute_black.svg", use: "Tuile noire évidée — avatar, réseaux sociaux", bg: "#f1f3f5" },
  { f: "banniere_la_bonne_chute_black.png", use: "Bannière sur fond noir — image de partage (Open Graph / Twitter)", bg: "#000000" },
  { f: "banniere_la_bonne_chute_white.png", use: "Bannière sur fond blanc — en-tête des e-mails", bg: "#ffffff" },
];

const DERIVED = [
  ["/icons/icon-192.png", "Icône PWA 192 px"],
  ["/icons/icon-512.png", "Icône PWA 512 px"],
  ["/icons/maskable-512.png", "Icône PWA « maskable » (zone sûre 80 %)"],
  ["/apple-icon.png", "Apple touch icon 180 px"],
  ["/icon.png", "Favicon"],
] as const;

export default function Page() {
  return (
    <div className="mx-auto flex max-w-4xl flex-col gap-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Interne</p>
        <h1 className="font-display text-3xl font-bold">Charte de marque</h1>
        <p className="mt-2 text-sm text-text-2">Fichiers officiels dans <code>public/brand</code>. Dérivés régénérés par <code>node scripts/brand-assets.mjs</code>.</p>
      </header>
      <Card className="flex flex-col gap-2 text-sm leading-relaxed">
        <h2 className="font-display text-lg font-semibold">Règles</h2>
        <ul className="list-disc space-y-1 pl-5 text-text-2">
          <li>Ne jamais déformer (toujours largeur ou hauteur automatique), ni recolorer, ni ajouter d&apos;ombre ou de contour.</li>
          <li>Zone de protection : un quart de la hauteur du symbole libre de tout élément, sur chaque côté.</li>
          <li>Taille minimale : 24 px de haut à l&apos;écran, 10 mm à l&apos;impression.</li>
          <li>Noir sur fond clair, blanc sur fond sombre — la variante suit le thème de l&apos;utilisateur (clair, sombre ou système).</li>
        </ul>
      </Card>
      <div className="grid gap-4 sm:grid-cols-2">
        {FILES.map((x) => (
          <Card key={x.f} className="flex flex-col gap-3">
            <div className="flex h-40 items-center justify-center rounded-md p-6" style={{ background: x.bg }}>
              <img src={`/brand/${x.f}`} alt={x.use} className="max-h-full w-auto max-w-full" />
            </div>
            <p className="text-sm font-semibold">{x.f}</p>
            <p className="text-xs text-text-2">{x.use}</p>
          </Card>
        ))}
      </div>
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Dérivés générés</h2>
        <div className="flex flex-wrap items-end gap-6">
          {DERIVED.map(([src, label]) => (
            <figure key={src} className="flex flex-col items-center gap-2 text-xs text-text-2">
              <img src={src} alt={label} width={96} height={96} className="h-24 w-24 rounded-md" />
              <figcaption>{label}</figcaption>
            </figure>
          ))}
        </div>
        <img src="/opengraph-image.png" alt="Image de partage 1200 × 630" className="w-full max-w-xl rounded-md" />
      </Card>
    </div>
  );
}
