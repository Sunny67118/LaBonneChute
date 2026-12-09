import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { hasFeature } from "@/lib/entitlements";
import { TARGET_FIELDS } from "@/server/importer";
import { Alert, ButtonLink, PageHeader, Table } from "@/components/ui";
import { ImportWizard } from "@/components/import-wizard";
import { dateFr } from "@/lib/format";

export const metadata = { title: "Import Excel / CSV" };

export default async function Page() {
  const ctx = await requireOrg();
  const allowed = hasFeature(ctx.org, "entry_excel");
  const batches = await (await getDb()).query<{ filename: string; total_rows: number; imported_rows: number; created_at: string }>("select * from import_batches where organization_id = $1 order by created_at desc limit 10", [ctx.org.id]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Import Excel / CSV" subtitle="Votre fichier hebdomadaire de chutes, publié en un glisser-déposer. Commission vendeur 0 %." actions={<ButtonLink href="/api/import/modele" variant="secondary">⬇ Modèle de fichier</ButtonLink>} />
      {allowed ? <ImportWizard fields={TARGET_FIELDS.map((f) => ({ key: f.key, label: f.label, required: "required" in f ? f.required : false }))} /> : <Alert>L&apos;import Excel est inclus dans les formules <Link className="underline" href="/app/abonnement">Volume et Connecté</Link>.</Alert>}
      {batches.length > 0 && <Table head={["Fichier", "Lignes", "Importées", "Date"]} rows={batches.map((b) => [b.filename, b.total_rows, b.imported_rows, dateFr(b.created_at, true)])} />}
    </div>
  );
}
