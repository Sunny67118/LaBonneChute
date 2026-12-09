import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";

export const metadata = { title: "Aide" };

const FAQ: [string, string][] = [
  ["Comment déclarer une chute ?", "Menu « Déclarer » : prenez 1 à 5 photos (benne, rack, palette). La matière, la forme, l'état et le poids sont proposés automatiquement ; vous corrigez si besoin, puis publiez. Vous pouvez aussi imprimer le QR code de votre atelier (Paramètres) pour ouvrir directement la déclaration."],
  ["Comment est calculé le prix suggéré ?", "Prix du neuf (milieu de la fourchette de référence) × 50 %, à ajuster entre 40 et 60 %. Au-delà, un avertissement s'affiche (sans blocage). Vous voyez en direct la comparaison avec le ferrailleur."],
  ["Quand suis-je payé ?", "L'acheteur paie en ligne au moment de l'achat. Les fonds sont retenus par le prestataire de paiement et vous sont versés à la confirmation de réception (avec pesée), ou automatiquement après 5 jours ouvrés sans litige."],
  ["Qui transporte ?", "Par défaut l'acheteur vient chercher (enlèvement gratuit, créneau proposé dans l'application). Sinon, livraison par un transporteur partenaire au prix coûtant. La Bonne Chute ne transporte ni ne stocke jamais la matière."],
  ["Quels documents sont générés ?", "Entrée du registre chronologique des déchets (obligatoire pour le producteur, à conserver au moins 3 ans), certificat de cession, factures, certificat d'impact. Le bordereau Trackdéchets est facultatif pour les déchets non dangereux."],
  ["Déchet ou sous-produit ?", "Une chute propre réutilisable peut, sous conditions, être un sous-produit. Ce point doit être confirmé par un juriste : chaque lot a un champ « qualification juridique » (par défaut « à confirmer ») qui choisit le modèle de documents."],
  ["Que fait l'IA de mes photos ?", "Elle propose une description que vous validez toujours. Avec votre accord (CGU), les prédictions et corrections sont conservées pour améliorer le service."],
  ["Un problème à la réception ?", "Ouvrez un litige depuis l'achat, avec photos, avant de confirmer la réception. Le paiement reste bloqué et l'équipe arbitre."],
];

export default function Page() {
  return (
    <div className="max-w-3xl">
      <PageHeader title="Comment ça marche" subtitle="Les réponses courtes aux questions fréquentes." />
      <div className="flex flex-col gap-3">
        {FAQ.map(([q, a]) => (
          <Card key={q}>
            <details>
              <summary className="cursor-pointer font-semibold">{q}</summary>
              <p className="mt-2 text-sm text-muted">{a}</p>
            </details>
          </Card>
        ))}
      </div>
      <p className="mt-6 text-sm">Méthode de calcul de l&apos;impact : <Link className="underline" href="/legal/methodologie">méthodologie</Link>.</p>
    </div>
  );
}
