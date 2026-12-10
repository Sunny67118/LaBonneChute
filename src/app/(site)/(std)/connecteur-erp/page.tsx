import Link from "next/link";
import { Badge, Button, Card, Flash, PageHeader } from "@/components/ui";
import { ErpArchitecture } from "@/components/illustrations";
import { IllustratedTutorial } from "@/components/illustrations/tutorial";
import { TUTORIALS } from "@/components/illustrations/tutorials";
import { ERP_STATUS_LABELS, listErpConnectors } from "@/server/erp-connectors";
import { erpInterestAction } from "@/app/actions/erp";

export const metadata = { title: "Connecteur ERP" };
export const dynamic = "force-dynamic";

/** Connecteur ERP (P3) : architecture, état des connecteurs (administrable, « En préparation » par défaut), « Être prévenu ». */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const connectors = await listErpConnectors();
  return (
    <div className="flex flex-col gap-8">
      <PageHeader title="Connecteur ERP" subtitle="Vos chutes déclarées dans votre logiciel de gestion, publiées sans ressaisie (formule Connecté)." />
      <Flash sp={sp} />

      <Card>
        <h2 className="mb-3 font-display text-xl font-semibold">Comment ça fonctionne</h2>
        <ErpArchitecture className="h-auto w-full max-w-3xl" title="Votre ERP, un connecteur d'export, l'API La Bonne Chute, puis les acheteurs prévenus." />
        <p className="mt-3 text-sm text-text-2">Aujourd&apos;hui, la liaison passe par notre <a href="/api/docs" className="underline">API documentée</a> : votre intégrateur exporte les chutes et les envoie. Des connecteurs prêts à l&apos;emploi sont en préparation.</p>
      </Card>

      <section aria-labelledby="etat">
        <h2 id="etat" className="mb-3 font-display text-xl font-semibold">État des connecteurs</h2>
        <div className="grid gap-4 md:grid-cols-2">
          {connectors.map((c) => (
            <Card key={c.code} className="flex flex-col gap-2" data-connector={c.code}>
              <div className="flex items-center justify-between gap-2">
                <p className="font-display text-lg font-semibold">{c.name}</p>
                <Badge tone={c.status === "disponible" ? "green" : c.status === "pilote" ? "warning" : undefined}>{ERP_STATUS_LABELS[c.status]}</Badge>
              </div>
              <p className="text-sm text-text-2">{c.note ?? "Connecteur non encore construit. Aucune compatibilité n'est annoncée tant qu'elle n'a pas été testée avec un client pilote."}</p>
            </Card>
          ))}
        </div>
      </section>

      <section aria-labelledby="etapes">
        <h2 id="etapes" className="mb-3 font-display text-xl font-semibold">Mise en place en 3 étapes</h2>
        <IllustratedTutorial steps={TUTORIALS.erp.steps} />
        <p className="mt-3 text-sm text-text-2">Frais d&apos;installation de la formule Connecté facturés uniquement à l&apos;activation effective du connecteur.</p>
      </section>

      <Card id="etre-prevenu" className="scroll-mt-24">
        <h2 className="mb-1 font-display text-xl font-semibold">Être prévenu</h2>
        <p className="mb-4 text-sm text-text-2">Laissez votre adresse : un seul e-mail quand le connecteur choisi avancera.</p>
        <form action={erpInterestAction} className="grid gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">Connecteur
            <select name="connector" className="rounded-xl border border-line bg-bg-1 px-3 py-2">
              {connectors.map((c) => <option key={c.code} value={c.code}>{c.name}</option>)}
            </select>
          </label>
          <label className="flex flex-col gap-1 text-sm">E-mail professionnel
            <input name="email" type="email" required maxLength={200} autoComplete="email" className="rounded-xl border border-line bg-bg-1 px-3 py-2" />
          </label>
          <label className="flex flex-col gap-1 text-sm sm:col-span-2">Entreprise (facultatif)
            <input name="company" maxLength={120} autoComplete="organization" className="rounded-xl border border-line bg-bg-1 px-3 py-2" />
          </label>
          <label className="flex items-start gap-2 text-sm sm:col-span-2">
            <input type="checkbox" name="consent" required className="mt-1 h-4 w-4" />
            <span>J&apos;accepte que La Bonne Chute conserve mon e-mail pour me prévenir de l&apos;avancement de ce connecteur. Désinscription et suppression sur simple demande (<Link href="/legal/confidentialite" className="underline">politique de confidentialité</Link>).</span>
          </label>
          <div className="sm:col-span-2"><Button>Me prévenir</Button></div>
        </form>
      </Card>

      <p className="text-xs text-text-3">SAP et Divalto sont des marques de leurs détenteurs respectifs. La Bonne Chute n&apos;est ni affiliée à ces éditeurs, ni partenaire, ni certifiée par eux ; aucun logo n&apos;est utilisé.</p>
    </div>
  );
}
