import Link from "next/link";
import { TutoCsv1, TutoCsv2, TutoCsv3, TutoErp1, TutoErp2, TutoErp3, TutoForecast1, TutoForecast2, TutoForecast3, TutoPhoto1, TutoPhoto2, TutoPhoto3 } from "./index";
import type { TutorialStep } from "./tutorial";

/** Tutoriels A à D (P4). Textes en langage courant ; aucune promesse de compatibilité non vérifiée. */
export const TUTORIALS: Record<"photo" | "csv" | "erp" | "previsions", { title: string; intro: string; steps: TutorialStep[] }> = {
  photo: {
    title: "A. Publier un lot en photo",
    intro: "Le parcours le plus simple, depuis un téléphone, en quelques minutes.",
    steps: [
      { title: "Photographiez le lot", text: "Une à huit photos, de près et de loin. Toutes les formules.", Illustration: TutoPhoto1 },
      { title: "Vérifiez la fiche proposée", text: "Matière, forme, poids et prix sont pré-remplis : corrigez ce qui ne va pas, complétez la fiche technique.", Illustration: TutoPhoto2 },
      { title: "Publiez", text: "Les acheteurs proches sont prévenus. Le paiement et les documents suivent automatiquement.", Illustration: TutoPhoto3 },
    ],
  },
  csv: {
    title: "B. Importer plusieurs lots avec un fichier CSV ou Excel",
    intro: "Pour publier d'un coup les chutes d'une semaine (formules Volume et Connecté).",
    steps: [
      {
        title: "Remplissez le modèle",
        text: <>Une ligne par lot. <a href="/exemples/exemple-import-lots.csv" download className="underline">Télécharger un exemple CSV</a> (données fictives) ou le <a href="/api/import/modele" className="underline">modèle Excel</a>.</>,
        Illustration: TutoCsv1,
      },
      { title: "Importez le fichier", text: "Glissez le fichier dans « Déclarer » : les colonnes sont reconnues, vous pouvez corriger leur correspondance.", Illustration: TutoCsv2 },
      { title: "Corrigez les lignes signalées", text: "Les lignes incomplètes restent en brouillon « à compléter » : rien n'est perdu.", Illustration: TutoCsv3 },
    ],
  },
  erp: {
    title: "C. Relier votre ERP (formule Connecté)",
    intro: "Les chutes déclarées dans votre logiciel de gestion sont publiées sans ressaisie, par l'API.",
    steps: [
      { title: "Repérez les chutes dans votre ERP", text: "Un article ou un emplacement « chutes » suffit souvent. Votre intégrateur sait l'exporter.", Illustration: TutoErp1 },
      { title: "Créez une clé d'API", text: <>Dans « Déclarer », section API. <Link href="/api/docs" className="underline">Documentation de l&apos;API</Link>.</>, Illustration: TutoErp2 },
      { title: "Publication automatique", text: <>Chaque export crée ou met à jour les lots. Connecteurs prêts à l&apos;emploi : <Link href="/connecteur-erp" className="underline">voir leur état d&apos;avancement</Link>.</>, Illustration: TutoErp3 },
    ],
  },
  previsions: {
    title: "D. Anticiper son approvisionnement (formule Connecté)",
    intro: "Savoir à l'avance si les chutes de vos voisins couvriront votre consommation.",
    steps: [
      { title: "Décrivez votre besoin", text: "Trois questions : la matière, la quantité et le rythme, la distance.", Illustration: TutoForecast1 },
      { title: "Choisissez vos sources régulières", text: "Les vendeurs qui déposent souvent la même matière près de chez vous. Un clic pour en ajouter une.", Illustration: TutoForecast2 },
      { title: "Lisez le verdict", text: "Vert, orange ou rouge, en une phrase, avec ce qu'il faut faire maintenant. Prévision informative, sans engagement des vendeurs.", Illustration: TutoForecast3 },
    ],
  },
};
