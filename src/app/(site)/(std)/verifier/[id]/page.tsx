import { getDb } from "@/server/db";
import { BadgeCheck } from "lucide-react";
import { Alert, Badge, Card, PageHeader } from "@/components/ui";
import { dateFr, materialLabel, num } from "@/lib/format";

export const metadata = { title: "Vérification de certificat" };

/** Page publique de vérification : aucune donnée sensible au-delà de ce qui figure sur le certificat. */
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const db = await getDb();
  const c = await db.one<{ public_id: string; org: string; siret: string | null; period_start: string; period_end: string; level: string; tonnes_reused: string; co2_avoided_kg: string | null; co2_note: string | null; created_at: string; breakdown: { material: string; tonnes: number }[]; number: string | null; sha256: string | null }>(
    `select c.*, o.name as org, o.siret, d.number, d.sha256 from impact_certificates c join organizations o on o.id = c.organization_id
     left join documents d on d.id = c.document_id where c.public_id = $1`,
    [id],
  );
  if (!c) return <div className="max-w-xl"><PageHeader title="Vérification de certificat" /><Alert tone="red">Aucun certificat ne correspond à l&apos;identifiant « {id} ».</Alert></div>;
  return (
    <div className="max-w-2xl">
      <PageHeader eyebrow={<span className="inline-flex items-center gap-1.5 text-success"><BadgeCheck aria-hidden className="h-4 w-4" /> Vérifié</span>} title="Certificat d'impact authentique" subtitle={`Identifiant ${c.public_id}`} />
      <Card>
        <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
          <dt className="text-muted">Organisation</dt><dd className="font-semibold">{c.org} {c.siret && <span className="text-muted">— SIRET {c.siret}</span>}</dd>
          <dt className="text-muted">Numéro</dt><dd>{c.number}</dd>
          <dt className="text-muted">Période</dt><dd>du {dateFr(c.period_start)} au {dateFr(c.period_end)}</dd>
          <dt className="text-muted">Niveau</dt><dd><Badge tone={c.level === "complet" ? "green" : "neutral"}>{c.level === "complet" ? "Complet" : "Simple"}</Badge></dd>
          <dt className="text-muted">Matière réutilisée</dt><dd className="font-semibold">{num(c.tonnes_reused, 3)} t</dd>
          {c.level === "complet" && (<><dt className="text-muted">CO2e évité</dt><dd>{c.co2_avoided_kg == null ? (c.co2_note ?? "CO2 non calculé") : `${num(c.co2_avoided_kg)} kg`}</dd></>)}
          <dt className="text-muted">Émis le</dt><dd>{dateFr(c.created_at, true)}</dd>
          <dt className="text-muted">Empreinte SHA-256</dt><dd className="break-all font-mono text-xs">{c.sha256}</dd>
        </dl>
        <ul className="mt-4 text-sm">{c.breakdown.map((b) => <li key={b.material}>{materialLabel(b.material)} : {num(b.tonnes, 3)} t</li>)}</ul>
      </Card>
      <p className="mt-3 text-xs text-muted">Relevé d&apos;impact : n&apos;ouvre droit à aucune compensation d&apos;émissions. Méthodologie publiée sur /legal/methodologie. Cibles ODD 12.2, 12.5, 12.6.</p>
    </div>
  );
}
