import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { REGULARITY_WEIGHTS } from "@/lib/forecast/stats";

export const metadata = { title: "Comment sont calculés la fiabilité et le verdict ?" };

const FACTORS: [keyof typeof REGULARITY_WEIGHTS, string, string][] = [
  ["intervals", "Régularité des intervalles", "Les dépôts arrivent-ils à intervalles semblables ? Plus l'écart entre deux dépôts varie, moins de points."],
  ["volumes", "Régularité des volumes", "Les quantités déposées sont-elles comparables d'un dépôt à l'autre ?"],
  ["punctuality", "Ponctualité", "Les dépôts arrivent-ils dans la fenêtre attendue (ou au rythme que le vendeur a déclaré) ?"],
  ["age", "Ancienneté", "Un flux observé depuis longtemps est plus fiable qu'un flux de quelques semaines."],
  ["spec", "Stabilité de la fiche technique", "La nuance et les dimensions restent-elles les mêmes d'un dépôt à l'autre ?"],
  ["conformity", "Conformité", "Part des ventes conclues sans litige."],
];

/** Page publique d'explication (transparence du score et des prévisions, chantier L5). */
export default function Page() {
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader title="Comment sont calculés la fiabilité et le verdict ?" subtitle="Une formule publique sur 100 points (« fiabilité de la source »), et des prévisions toujours données du cas prudent au cas favorable." />
      <Card>
        <h2 className="mb-2 font-semibold">Le score sur 100</h2>
        <ul className="flex flex-col gap-2 text-sm">
          {FACTORS.map(([k, label, text]) => (
            <li key={k}><strong>{label} — {REGULARITY_WEIGHTS[k]} points.</strong> {text}</li>
          ))}
        </ul>
        <p className="mt-3 text-sm">Catégories : <strong>très régulier</strong> à partir de 75, <strong>régulier</strong> à partir de 55, sinon <strong>irrégulier</strong>. Un flux avec un seul dépôt est <strong>ponctuel</strong> ; avec trop peu de dépôts, nous affichons « données insuffisantes » plutôt qu&apos;un chiffre trompeur.</p>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Les prévisions</h2>
        <p className="text-sm">Nous simulons des milliers de trajectoires possibles à partir de l&apos;historique du flux (intervalles et quantités), rapprochées de valeurs typiques de la famille de matière tant que l&apos;historique est court. Quand un flux a assez d&apos;historique, un modèle d&apos;apprentissage automatique (arbres de décision) peut prendre le relais, <strong>seulement s&apos;il a fait mieux que la méthode statistique sur les semaines récentes de ce flux</strong>.</p>
        <p className="mt-2 text-sm">Les résultats sont toujours donnés en fourchette : « 8 cas sur 10 » signifie que la quantité réelle devrait tomber dans cette fourchette 8 fois sur 10.</p>
      </Card>
      <Card>
        <h2 className="mb-2 font-semibold">Ce que vous voyez, ce que le vendeur protège</h2>
        <p className="text-sm">Les volumes de chutes révèlent l&apos;activité d&apos;une usine : un acheteur ne voit jamais l&apos;historique détaillé ni les volumes exacts, seulement une catégorie, une fourchette arrondie et une fenêtre de prochain dépôt. Le vendeur peut réduire cette visibilité (catégorie seule, ou « non communiqué »).</p>
        <p className="mt-2 text-sm">Prévisions informatives, sans engagement du vendeur. La plateforme ne voit que les dépôts faits chez nous.</p>
      </Card>
      <p className="text-sm"><Link href="/aide" className="underline">Retour à l&apos;aide</Link></p>
    </div>
  );
}
