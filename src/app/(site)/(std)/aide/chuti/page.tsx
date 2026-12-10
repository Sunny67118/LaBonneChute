import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { Chuti } from "@/components/chuti/chuti";
import { AskChuti } from "@/components/chuti/ask-chuti";
import { agentAvailable } from "@/server/agent/config";
import { llmProvider } from "@/server/agent/llm";

export const metadata = { title: "Vos données et Chuti" };

/** Page d'information RGPD sur l'assistant IA (§ Q5.8). Aucun secret affiché : seulement le type de service. */
export default async function Page() {
  const { settings } = await agentAvailable();
  const p = llmProvider();
  const service = !p.configured ? "aucun pour le moment (mode simplifié : recherche dans l'aide du site, sans IA externe)" : p.provider === "claude" ? "Claude (Anthropic)" : "Gemini (Google)";
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={`Vos données et ${settings.name}`} subtitle="Ce que fait l'assistant IA de La Bonne Chute, ce qu'il ne fait jamais, et vos droits." />
      <Card className="flex flex-col items-center gap-4 sm:flex-row">
        <Chuti variant="full" size={140} state="idle" decorative />
        <div className="space-y-2">
          <p>
            <strong>{settings.name}</strong> est l&apos;assistant IA de La Bonne Chute, une cigogne : ce n&apos;est pas un humain. Il répond à partir de l&apos;aide du site et
            de vos propres données, avec <strong>vos droits</strong>, jamais plus.
          </p>
          <AskChuti question="Que peux-tu faire pour moi ?" label="Essayer" />
        </div>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-display text-xl font-semibold">Ce que l&apos;assistant ne fait jamais</h2>
        <ul className="list-disc space-y-1 pl-5 text-text-2">
          <li>Payer, publier un lot, changer ou résilier un abonnement, valider une réception, ouvrir ou clôturer un litige, supprimer des données.</li>
          <li>Modifier votre mot de passe, votre e-mail, votre IBAN ou votre compte Stripe, accepter des CGU.</li>
          <li>Parler des autres entreprises ou donner leurs coordonnées ou leurs volumes.</li>
          <li>Donner un avis juridique, fiscal ou financier, ou promettre un prix, un délai ou un acheteur.</li>
        </ul>
        <p>Il peut <strong>préparer</strong> un brouillon, une alerte ou un besoin : rien n&apos;est fait sans votre clic sur « Confirmer ».</p>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-display text-xl font-semibold">Service d&apos;IA externe</h2>
        <p>Service utilisé actuellement : {service}.</p>
        <p className="text-text-2">
          Seul le strict nécessaire est envoyé : votre question, la page où vous êtes (sans votre nom, e-mail, SIRET ni adresse) et des résultats réduits (par exemple le statut
          d&apos;un lot). Les numéros de carte, IBAN et mots de passe détectés sont masqués avant tout envoi. <strong>N&apos;y saisissez ni mot de passe, ni données bancaires.</strong>
        </p>
        <p className="text-text-2">Les conversations ne servent pas à entraîner un modèle.</p>
      </Card>
      <Card className="space-y-2">
        <h2 className="font-display text-xl font-semibold">Conservation et suppression</h2>
        <p className="text-text-2">
          Visiteurs non connectés : la conversation reste dans votre navigateur le temps de la session, rien n&apos;est enregistré chez nous. Utilisateurs connectés : les
          conversations sont conservées <strong>{settings.retention_days} jours</strong>, puis supprimées automatiquement.
        </p>
        <p className="text-text-2">
          Vous pouvez supprimer une conversation ou tout votre historique depuis le panneau (bouton « Historique »). L&apos;équipe ne consulte une conversation que si vous
          l&apos;avez signalée ou si vous l&apos;avez partagée en écrivant au support ; chaque consultation est journalisée.
        </p>
        <p className="text-text-2">
          Plus d&apos;informations : <Link className="underline" href="/legal/confidentialite">politique de confidentialité</Link> et <Link className="underline" href="/legal/cgu">CGU</Link>.
        </p>
      </Card>
    </div>
  );
}
