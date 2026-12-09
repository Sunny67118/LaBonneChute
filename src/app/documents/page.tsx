import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { signedUrl } from "@/server/storage";
import { Alert, Button, Card, Field, Input, PageHeader, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Documents" };

const KIND: Record<string, string> = { cession: "Certificat de cession", facture: "Facture", certificat_rse: "Certificat d'impact", registre: "Registre", bsd: "Bordereau Trackdéchets" };

export default async function Page() {
  const ctx = await requireOrg();
  const db = await getDb();
  const docs = await db.query<{ id: string; kind: string; number: string; storage_path: string; created_at: string; reference: string | null; sha256: string }>(
    "select d.*, t.reference from documents d left join transactions t on t.id = d.transaction_id where d.organization_id = $1 order by d.created_at desc",
    [ctx.org.id],
  );
  const y = new Date().getFullYear();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Documents" subtitle="Générés automatiquement, horodatés et conservés. Zéro paperasse." />
      {ctx.org.can_sell && (
        <Card>
          <h2 className="font-bold">Registre chronologique des déchets</h2>
          <p className="mb-3 text-sm text-muted">Obligatoire pour tout producteur de déchets ; à conserver au moins 3 ans. Rempli automatiquement à chaque vente.</p>
          <form action="/api/registre" method="get" className="flex flex-wrap items-end gap-2">
            <Field label="Du" htmlFor="f"><Input id="f" name="from" type="date" defaultValue={`${y}-01-01`} /></Field>
            <Field label="Au" htmlFor="t"><Input id="t" name="to" type="date" defaultValue={`${y}-12-31`} /></Field>
            <Button name="format" value="pdf" variant="secondary">Export PDF</Button>
            <Button name="format" value="csv" variant="secondary">Export CSV</Button>
          </form>
          <p className="mt-3 text-xs text-muted">Traçabilité Trackdéchets : facultative pour les déchets non dangereux. {process.env.TRACKDECHETS_MODE === "api" ? "Connecteur activé." : "Connecteur désactivé (voir ROADMAP)."}</p>
        </Card>
      )}
      <Alert>Modèles de documents à faire valider par un juriste (projet étudiant). La qualification déchet / sous-produit de chaque lot est à confirmer.</Alert>
      <Table
        head={["Type", "Numéro", "Transaction", "Date", "Empreinte"]}
        rows={docs.map((d) => [
          KIND[d.kind] ?? d.kind,
          <a key="a" className="font-semibold underline" href={signedUrl(d.storage_path)} target="_blank" rel="noreferrer">📄 {d.number}</a>,
          d.reference ?? "—",
          dateFr(d.created_at, true),
          <code key="h" className="text-xs">{d.sha256.slice(0, 12)}…</code>,
        ])}
        empty="Aucun document pour l'instant : ils sont créés au paiement de chaque transaction."
      />
    </div>
  );
}
