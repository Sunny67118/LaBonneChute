import { getDb } from "@/server/db";
import { Badge, Button, Flash, PageHeader, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { adminForcePlanAction, adminOrgAction } from "@/app/actions/admin";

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
            <details className="w-full">
              <summary className="cursor-pointer text-xs underline">Changer la formule</summary>
              <form action={adminForcePlanAction} className="mt-2 flex flex-col gap-1.5 text-xs">
                <input type="hidden" name="id" value={o.id} />
                <select name="plan" defaultValue={o.plan} aria-label="Formule" className="min-h-8 rounded border border-line bg-bg-1 px-2">
                  <option value="essentiel">Essentiel</option>
                  <option value="volume">Volume</option>
                  <option value="connecte">Connecté</option>
                </select>
                <input name="trial_days" type="number" min={0} max={90} placeholder="Jours d'essai (facultatif)" aria-label="Jours d'essai" className="min-h-8 rounded border border-line bg-bg-1 px-2" />
                <input name="reason" required minLength={3} placeholder="Motif (journalisé)" aria-label="Motif" className="min-h-8 rounded border border-line bg-bg-1 px-2" />
                <Button variant="secondary" className="min-h-8 px-2 py-1 text-xs">Appliquer (réauthentification)</Button>
              </form>
            </details>
          </div>,
        ])}
      />
    </div>
  );
}
