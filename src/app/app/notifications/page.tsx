import Link from "next/link";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { Button, Card, EmptyState, PageHeader } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { markAllReadAction } from "@/app/actions/misc";

export const metadata = { title: "Notifications" };

export default async function Page() {
  const ctx = await requireOrg();
  const db = await getDb();
  const rows = await db.query<{ id: string; title: string; body: string | null; link: string | null; created_at: string; read_at: string | null }>("select * from notifications where organization_id = $1 order by created_at desc limit 100", [ctx.org.id]);
  return (
    <div className="max-w-3xl">
      <PageHeader title="Notifications" actions={<form action={markAllReadAction}><Button variant="secondary">Tout marquer comme lu</Button></form>} />
      {rows.length === 0 ? <EmptyState title="Aucune notification" /> : (
        <Card className="divide-y divide-border p-0">
          {rows.map((n) => (
            <div key={n.id} className={`p-4 ${n.read_at ? "" : "bg-orange-soft/40"}`}>
              <Link href={n.link ?? "#"} className="font-semibold">{n.title}</Link>
              {n.body && <p className="mt-1 whitespace-pre-line text-sm text-muted">{n.body}</p>}
              <p className="mt-1 text-xs text-muted">{dateFr(n.created_at, true)}</p>
            </div>
          ))}
        </Card>
      )}
    </div>
  );
}
