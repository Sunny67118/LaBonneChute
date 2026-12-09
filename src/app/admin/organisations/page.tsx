import { getDb } from "@/server/db";
import { Badge, Button, Flash, PageHeader, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { adminOrgAction } from "../../actions/admin";

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const db = await getDb();
  const orgs = await db.query<{ id: string; name: string; siret: string | null; naf_code: string | null; city: string | null; can_sell: boolean; can_buy: boolean; plan: string; subscription_status: string; verification_status: string; status: string; created_at: string; lots: number }>(
    `select o.*, (select count(*)::int from lots l where l.seller_org_id = o.id) lots from organizations o order by (o.verification_status in ('pending','manual_review')) desc, o.created_at desc`,
  );
  const btn = (id: string, op: string, label: string, v: "secondary" | "ghost" | "danger" = "secondary") => (
    <form key={op} action={adminOrgAction}><input type="hidden" name="id" value={id} /><input type="hidden" name="op" value={op} /><Button variant={v} className="min-h-8 px-2 py-1 text-xs">{label}</Button></form>
  );
  return (
    <div>
      <PageHeader title="Organisations" subtitle={`${orgs.length} organisations`} actions={<a className="rounded-lg border border-border px-3 py-2 text-sm font-semibold" href="/api/admin/export?table=organizations">⬇ CSV</a>} />
      <Flash sp={sp} />
      <Table
        head={["Raison sociale", "SIRET / NAF", "Ville", "Profils", "Formule", "Vérification", "Statut", "Inscrite", "Actions"]}
        rows={orgs.map((o) => [
          <span key="n" className="font-semibold">{o.name}</span>,
          <span key="s" className="text-xs">{o.siret}<br />{o.naf_code}</span>,
          o.city,
          [o.can_sell && "vend", o.can_buy && "achète"].filter(Boolean).join(" + "),
          `${o.plan} (${o.subscription_status})`,
          <Badge key="v" tone={o.verification_status === "verified" ? "green" : o.verification_status === "rejected" ? "red" : "orange"}>{o.verification_status}</Badge>,
          <Badge key="st" tone={o.status === "active" ? "green" : "red"}>{o.status}</Badge>,
          dateFr(o.created_at),
          <div key="a" className="flex flex-wrap gap-1">
            {o.verification_status !== "verified" && btn(o.id, "verify", "Valider")}
            {o.verification_status !== "rejected" && o.verification_status !== "verified" && btn(o.id, "reject", "Refuser", "ghost")}
            {o.status === "active" ? btn(o.id, "suspend", "Suspendre", "danger") : btn(o.id, "reactivate", "Réactiver")}
            {o.can_sell && <a className="text-xs underline" href={`/api/registre?org=${o.id}&format=pdf`}>Registre</a>}
          </div>,
        ])}
      />
    </div>
  );
}
