import { requireAdmin } from "@/server/auth";
import { getDb } from "@/server/db";
import { Button, Card, Flash, PageHeader } from "@/components/ui";
import { ERP_STATUS_LABELS, listErpConnectors } from "@/server/erp-connectors";
import { erpStatusAction } from "@/app/actions/erp";

export const metadata = { title: "Connecteurs ERP" };

/** Statut public des connecteurs ERP (« En préparation » par défaut) et nombre d'inscriptions « Être prévenu ». */
export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  await requireAdmin();
  const [connectors, counts] = await Promise.all([
    listErpConnectors(),
    (await getDb()).query<{ connector: string; n: number }>("select connector, count(*)::int n from erp_interest group by 1"),
  ]);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader title="Connecteurs ERP" subtitle="Statut affiché sur /connecteur-erp. Ne passez à « Disponible » qu'après un pilote réussi chez un client." />
      <Flash sp={sp} />
      {connectors.map((c) => (
        <Card key={c.code}>
          <form action={erpStatusAction} className="flex flex-wrap items-end gap-3">
            <input type="hidden" name="code" value={c.code} />
            <p className="w-32 font-semibold">{c.name}</p>
            <label className="flex flex-col gap-1 text-sm">Statut
              <select name="status" defaultValue={c.status} className="rounded-xl border border-line bg-bg-1 px-3 py-2">
                {Object.entries(ERP_STATUS_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
            </label>
            <label className="flex flex-1 flex-col gap-1 text-sm">Note publique (facultative)
              <input name="note" defaultValue={c.note ?? ""} maxLength={200} className="rounded-xl border border-line bg-bg-1 px-3 py-2" />
            </label>
            <Button variant="secondary">Enregistrer</Button>
            <p className="w-full text-xs text-text-2">{counts.find((x) => x.connector === c.code)?.n ?? 0} inscription(s) « Être prévenu ».</p>
          </form>
        </Card>
      ))}
    </div>
  );
}
