import { Download } from "lucide-react";
import { getDb } from "@/server/db";
import { TARGET_FIELDS } from "@/server/importer";
import { ButtonLink, Card, Table } from "@/components/ui";
import { ImportWizard } from "@/components/import-wizard";
import { MATERIALS, dateFr } from "@/lib/format";

/** Onglet « Import Excel / CSV » : modèle, dépôt, mapping, erreurs, historique. */
export async function ExcelPanel({ orgId }: { orgId: string }) {
  const batches = await (await getDb()).query<{ filename: string; total_rows: number; imported_rows: number; created_at: string }>(
    "select * from import_batches where organization_id = $1 order by created_at desc limit 10",
    [orgId],
  );
  return (
    <div className="flex flex-col gap-4">
      <Card className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-text-2">Votre fichier hebdomadaire de chutes, publié en un glisser-déposer. Colonnes reconnues automatiquement, erreurs signalées ligne par ligne.</p>
        <ButtonLink href="/api/import/modele" variant="secondary"><Download aria-hidden className="h-4 w-4" /> Modèle de fichier</ButtonLink>
        <span className="text-sm text-muted">
          Modèle avec fiche technique :{" "}
          {MATERIALS.map((m, i) => (
            <span key={m.code}>{i > 0 && " · "}<a className="underline" href={`/api/import/modele?famille=${m.code}`}>{m.label}</a></span>
          ))}
        </span>
      </Card>
      <ImportWizard fields={TARGET_FIELDS.map((f) => ({ key: f.key, label: f.label, required: "required" in f ? f.required : false }))} />
      {batches.length > 0 && (
        <section aria-label="Historique des imports">
          <h2 className="mb-2 font-display font-semibold">Historique des imports</h2>
          <Table head={["Fichier", "Lignes", "Importées", "Date"]} rows={batches.map((b) => [b.filename, b.total_rows, b.imported_rows, dateFr(b.created_at, true)])} />
        </section>
      )}
    </div>
  );
}
