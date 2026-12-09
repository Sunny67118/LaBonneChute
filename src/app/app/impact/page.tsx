import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { impactLines, METHODOLOGY } from "@/server/impact-service";
import { signedUrl } from "@/server/storage";
import { rseLevel } from "@/lib/entitlements";
import { Alert, Badge, Button, Card, Field, Flash, Input, PageHeader, Stat, Table } from "@/components/ui";
import { dateFr, eur, materialLabel, num } from "@/lib/format";
import { generateCertificateAction } from "@/app/actions/misc";

export const metadata = { title: "Impact RSE" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const level = rseLevel(ctx.org);
  const [{ impact, revenueCents, count }, certs] = await Promise.all([
    impactLines({ orgId: ctx.org.id, role: "any" }),
    (await getDb()).query<{ public_id: string; period_start: string; period_end: string; level: string; tonnes_reused: string; storage_path: string | null; created_at: string }>(
      "select c.*, d.storage_path from impact_certificates c left join documents d on d.id = c.document_id where c.organization_id = $1 order by c.created_at desc",
      [ctx.org.id],
    ),
  ]);
  const y = new Date().getFullYear();
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Preuve d'impact — ODD 12" subtitle={<>Niveau de certificat : <Badge tone={level === "complet" ? "green" : "neutral"}>{level === "complet" ? "Complet" : "Simple"}</Badge> {level === "simple" && <Link className="text-sm underline" href="/app/abonnement">Passer au complet</Link>}</>} />
      <Flash sp={sp} />
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Stat label="Matière détournée de la benne" value={`${num(impact.tonnesReused, 2)} t`} hint={`${count} transaction(s)`} />
        <Stat label="CO2e évité" value={impact.co2AvoidedKg == null ? "non calculé" : `${num(impact.co2AvoidedKg)} kg`} hint={impact.co2Note ?? "Base Empreinte ADEME"} />
        <Stat label="Distance moyenne" value={impact.avgDistanceKm == null ? "—" : `${num(impact.avgDistanceKm, 0)} km`} />
        <Stat label="Revenus rendus (ventes nettes)" value={eur(revenueCents, { decimals: false })} />
      </div>
      <Card>
        <h2 className="mb-2 font-bold">Par matière</h2>
        <Table head={["Matière", "Tonnes réutilisées", "kg CO2e évités"]} rows={impact.byMaterial.map((m) => [materialLabel(m.material), num(m.tonnes, 3), m.co2AvoidedKg == null ? "non calculé" : num(m.co2AvoidedKg)])} empty="Pas encore de matière réutilisée." />
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Générer un certificat (PDF numéroté, vérifiable publiquement)</h2>
        <form action={generateCertificateAction} className="flex flex-wrap items-end gap-2">
          <Field label="Du" htmlFor="f"><Input id="f" name="from" type="date" defaultValue={`${y}-01-01`} /></Field>
          <Field label="Au" htmlFor="t"><Input id="t" name="to" type="date" defaultValue={`${y}-12-31`} /></Field>
          <Button variant="green">Générer</Button>
        </form>
        <div className="mt-4">
          <Table head={["Identifiant", "Période", "Niveau", "Tonnes", "PDF", "Vérification"]} rows={certs.map((c) => [c.public_id, `${dateFr(c.period_start)} → ${dateFr(c.period_end)}`, c.level, num(c.tonnes_reused, 3), c.storage_path ? <a key="p" className="underline" href={signedUrl(c.storage_path)} target="_blank" rel="noreferrer">📄 PDF</a> : "—", <Link key="v" className="underline" href={`/verifier/${c.public_id}`}>/verifier/{c.public_id}</Link>])} empty="Aucun certificat généré." />
        </div>
      </Card>
      <Alert>Relevé d&apos;impact : n&apos;ouvre droit à aucune compensation d&apos;émissions. Aucun chiffre CO2 n&apos;est affiché sans facteur d&apos;émission renseigné et sourcé.</Alert>
      <Card>
        <h2 className="mb-2 font-bold">Méthodologie</h2>
        <ul className="list-disc pl-5 text-sm text-muted">{METHODOLOGY.map((m) => <li key={m}>{m}</li>)}</ul>
      </Card>
    </div>
  );
}
