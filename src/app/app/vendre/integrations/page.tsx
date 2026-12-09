import Link from "next/link";
import { cookies } from "next/headers";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { hasFeature } from "@/lib/entitlements";
import { Alert, Badge, Button, ButtonLink, Card, Field, Flash, Input, PageHeader, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { createApiKeyAction, createWebhookAction, deleteWebhookAction, revokeApiKeyAction } from "@/app/actions/misc";

export const metadata = { title: "API & webhooks" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const allowed = hasFeature(ctx.org, "entry_api");
  const db = await getDb();
  const newKey = (await cookies()).get("lbc_new_key")?.value;
  const keys = await db.query<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }>("select * from api_keys where organization_id = $1 order by created_at desc", [ctx.org.id]);
  const hooks = await db.query<{ id: string; url: string; secret: string; events: string[] }>("select * from webhooks where organization_id = $1", [ctx.org.id]);
  const deliveries = await db.query<{ event: string; status_code: number | null; error: string | null; created_at: string; url: string }>("select d.*, w.url from webhook_deliveries d join webhooks w on w.id = d.webhook_id where w.organization_id = $1 order by d.created_at desc limit 10", [ctx.org.id]);
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="API & webhooks" subtitle="Formule Connecté : vos lots sont créés automatiquement depuis votre ERP / MES." actions={<ButtonLink href="/api/docs" variant="secondary">Documentation API (OpenAPI)</ButtonLink>} />
      <Flash sp={sp} />
      {!allowed && <Alert>L&apos;API et les webhooks sont inclus dans la formule <Link className="underline" href="/app/abonnement">Connecté</Link>.</Alert>}
      {newKey && <Alert tone="green">Votre nouvelle clé : <code className="break-all font-mono">{newKey}</code><br />Copiez-la maintenant, elle ne sera plus affichée.</Alert>}
      <Card>
        <h2 className="mb-3 font-bold">Clés API</h2>
        <Table head={["Nom", "Préfixe", "Créée", "Dernier usage", "État", ""]} rows={keys.map((k) => [k.name, <code key="p">{k.prefix}…</code>, dateFr(k.created_at), dateFr(k.last_used_at, true), k.revoked_at ? <Badge key="b">révoquée</Badge> : <Badge key="b" tone="green">active</Badge>, k.revoked_at ? "" : <form key="f" action={revokeApiKeyAction}><input type="hidden" name="id" value={k.id} /><Button variant="ghost">Révoquer</Button></form>])} empty="Aucune clé." />
        <form action={createApiKeyAction} className="mt-3 flex gap-2"><label htmlFor="kn" className="sr-only">Nom</label><Input id="kn" name="name" placeholder="Ex. ERP production" /><Button disabled={!allowed}>Créer une clé</Button></form>
        <p className="mt-2 text-xs text-muted">Rotation : créez une nouvelle clé, mettez à jour votre connecteur, puis révoquez l&apos;ancienne. Seule l&apos;empreinte de la clé est stockée.</p>
      </Card>
      <Card>
        <h2 className="mb-3 font-bold">Webhooks sortants (signés HMAC-SHA256)</h2>
        <ul className="mb-3 flex flex-col gap-2 text-sm">
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border p-3">
              <span><code>{h.url}</code> — {h.events.join(", ")}<br /><span className="text-xs text-muted">Secret : <code>{h.secret}</code></span></span>
              <form action={deleteWebhookAction}><input type="hidden" name="id" value={h.id} /><Button variant="ghost">Supprimer</Button></form>
            </li>
          ))}
        </ul>
        <form action={createWebhookAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          <Field label="URL HTTPS" htmlFor="u"><Input id="u" name="url" placeholder="https://erp.exemple.fr/webhooks/lbc" /></Field>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="events" value="lot.sold" defaultChecked /> lot.sold</label>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="events" value="payment.released" defaultChecked /> payment.released</label>
          <Button disabled={!allowed}>Ajouter</Button>
        </form>
        <p className="mt-2 text-xs text-muted">En-tête <code>X-LBC-Signature: t=…,v1=…</code> = HMAC-SHA256(secret, «t.corps»). Vérifiez-le et refusez les horodatages de plus de 5 minutes.</p>
        {deliveries.length > 0 && <div className="mt-3"><Table head={["Événement", "URL", "Résultat", "Date"]} rows={deliveries.map((d) => [d.event, d.url, d.status_code ? `HTTP ${d.status_code}` : `Échec : ${d.error?.slice(0, 60)}`, dateFr(d.created_at, true)])} /></div>}
      </Card>
    </div>
  );
}
