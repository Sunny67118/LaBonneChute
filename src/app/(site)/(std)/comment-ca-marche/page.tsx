import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { EcosystemMap, PillarForecast, PillarLocal, PillarPhoto, PositioningMatrix } from "@/components/illustrations";

export const metadata = { title: "Comment ça marche" };

/** Comment ça marche (P2) : les 3 piliers, l'écosystème local (schéma 50 km), le positionnement (catégories, sans nom de concurrent). */
export default function Page() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Comment ça marche" subtitle="Une bourse locale : les chutes propres d'un atelier deviennent la matière première de son voisin." />

      <section aria-labelledby="piliers" className="grid gap-4 md:grid-cols-3">
        <h2 id="piliers" className="sr-only">Les trois piliers</h2>
        {[
          { Art: PillarPhoto, t: "1. Le vendeur publie en photo", b: "La fiche, le prix conseillé et les documents sont préparés à partir de la photo ; le vendeur vérifie et publie." },
          { Art: PillarLocal, t: "2. Un acheteur proche achète", b: "Paiement sécurisé par un prestataire agréé, enlèvement direct ou transporteur au prix coûtant, documents et preuve d'impact générés." },
          { Art: PillarForecast, t: "3. Les habitués anticipent", b: "Les vendeurs réguliers deviennent des « sources régulières » : avec la formule Connecté, l'acheteur sait si elles couvriront son besoin." },
        ].map(({ Art, t, b }) => (
          <Card key={t} className="flex flex-col gap-3">
            <Art className="h-auto w-full" />
            <h3 className="font-display text-lg font-semibold">{t}</h3>
            <p className="text-sm text-text-2">{b}</p>
          </Card>
        ))}
      </section>

      <section aria-labelledby="ecosysteme" className="grid items-center gap-6 lg:grid-cols-2">
        <EcosystemMap className="h-auto w-full" title="Schéma : entreprises qui vendent et qui achètent des chutes, dans un cercle de 50 km." />
        <div>
          <h2 id="ecosysteme" className="font-display text-2xl font-bold">Un écosystème de voisins</h2>
          <p className="mt-2 text-text-2">Nous mettons en relation des entreprises situées à moins de 50 km les unes des autres. Moins de transport, des chutes qui gardent leur valeur, et des relations qui peuvent devenir régulières.</p>
          <p className="mt-2 text-xs text-text-3">Schéma illustratif : il ne représente ni une carte réelle ni des entreprises existantes.</p>
        </div>
      </section>

      <section aria-labelledby="positionnement" className="grid items-center gap-6 lg:grid-cols-2">
        <div className="lg:order-2"><PositioningMatrix className="h-auto w-full" title="Matrice : local ou national, réemploi ou recyclage. La Bonne Chute est locale et orientée réemploi." /></div>
        <div>
          <h2 id="positionnement" className="font-display text-2xl font-bold">Où nous situons-nous ?</h2>
          <p className="mt-2 text-text-2">La matière est <strong>réemployée telle quelle</strong>, par une entreprise <strong>proche</strong>. Nous ne remplaçons ni les ferrailleurs ni les recycleurs : nous traitons les chutes propres qui valent mieux que la refonte.</p>
          <p className="mt-2 text-xs text-text-3">Catégories d&apos;acteurs, sans désignation d&apos;entreprise.</p>
        </div>
      </section>

      <section id="previsions" aria-labelledby="prev-t" className="scroll-mt-24">
        <Card>
          <h2 id="prev-t" className="font-display text-2xl font-bold">Prévisions d&apos;approvisionnement (formule Connecté)</h2>
          <p className="mt-2 text-text-2">Décrivez votre besoin en trois questions, choisissez vos sources régulières : un verdict en une phrase vous dit si les chutes de vos voisins suffiront sur 12 semaines, et quoi faire sinon. Prévision informative, calculée sur les dépôts faits sur la plateforme, sans engagement des vendeurs.</p>
          <p className="mt-3 text-sm"><Link href="/aide/tutoriels#previsions" className="underline">Tutoriel illustré</Link> · <Link href="/aide/glossaire" className="underline">Glossaire</Link> · <Link href="/tarifs" className="underline">Tarifs</Link></p>
        </Card>
      </section>

      <p className="text-sm text-text-2">Pour aller plus loin : <Link href="/aide/tutoriels" className="underline">tutoriels illustrés</Link>, <Link href="/connecteur-erp" className="underline">connecteur ERP</Link>.</p>
    </div>
  );
}
