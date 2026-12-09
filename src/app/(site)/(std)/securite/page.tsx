import { ShieldCheck } from "lucide-react";
import { Card } from "@/components/ui";

export const metadata = { title: "Sécurité" };

export default function Page() {
  return (
    <div className="mx-auto flex max-w-3xl flex-col gap-6">
      <header>
        <p className="text-xs font-semibold uppercase tracking-wider text-accent">Confiance</p>
        <h1 className="flex items-center gap-2 font-display text-3xl font-bold"><ShieldCheck aria-hidden className="h-7 w-7 text-accent" /> Sécurité</h1>
      </header>
      <Card className="flex flex-col gap-3 text-sm leading-relaxed">
        <h2 className="font-display text-lg font-semibold">Ce que nous faisons</h2>
        <ul className="list-disc space-y-1 pl-5 text-text-2">
          <li>Paiements traités par Stripe : aucune donnée de carte ne transite par nos serveurs ; l&apos;argent est retenu jusqu&apos;à la réception.</li>
          <li>Connexion protégée : mots de passe de 12 caractères minimum vérifiés contre les fuites connues, limitation des tentatives, double authentification (obligatoire pour l&apos;équipe).</li>
          <li>Chaque entreprise ne voit que ses propres données ; coordonnées et adresse exacte révélées seulement après paiement.</li>
          <li>Photos ré-encodées à l&apos;envoi, métadonnées et position GPS supprimées.</li>
          <li>Secrets uniquement côté serveur, jamais dans le code source ; dépendances surveillées automatiquement.</li>
        </ul>
      </Card>
      <Card className="flex flex-col gap-3 text-sm leading-relaxed">
        <h2 className="font-display text-lg font-semibold">Signaler une vulnérabilité</h2>
        <p className="text-text-2">
          Écrivez au contact indiqué dans <a className="underline" href="/.well-known/security.txt" rel="noopener">security.txt</a>. Nous accusons réception sous 72 h.
          Merci de ne pas accéder aux données d&apos;autres utilisateurs, de ne pas dégrader le service et de nous laisser le temps de corriger avant toute publication.
        </p>
      </Card>
    </div>
  );
}
