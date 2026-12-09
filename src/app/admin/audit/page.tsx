import { getDb } from "@/server/db";
import { PageHeader, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";

export default async function Page() {
  const rows = await (await getDb()).query<{ created_at: string; action: string; email: string | null; org: string | null; target_type: string | null; target_id: string | null; details: unknown }>(
    "select a.*, u.email, o.name org from audit_log a left join users u on u.id = a.actor_user_id left join organizations o on o.id = a.organization_id order by a.created_at desc limit 300",
  );
  return (
    <div>
      <PageHeader title="Journal d'audit" subtitle="Actions sensibles (300 dernières)." actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=audit_log">⬇ CSV</a>} />
      <Table head={["Date", "Action", "Utilisateur", "Organisation", "Cible", "Détails"]} rows={rows.map((r) => [dateFr(r.created_at, true), <code key="a">{r.action}</code>, r.email ?? "système", r.org, `${r.target_type ?? ""} ${r.target_id?.slice(0, 8) ?? ""}`, <code key="d" className="text-xs">{r.details ? JSON.stringify(r.details).slice(0, 120) : ""}</code>])} />
    </div>
  );
}
