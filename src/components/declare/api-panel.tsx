import { cookies } from "next/headers";
import { BookOpen } from "lucide-react";
import { getDb } from "@/server/db";
import { appUrl } from "@/server/stripe";
import { Alert, Badge, Button, ButtonLink, Card, Field, Input, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { createApiKeyAction, createWebhookAction, deleteWebhookAction, revokeApiKeyAction } from "@/app/actions/misc";

/** Onglet « API / connecteur ERP » : clés (créer / révoquer), exemples, documentation, état des webhooks. */
export async function ApiPanel({ orgId, allowed, back }: { orgId: string; allowed: boolean; back?: string }) {
  const db = await getDb();
  const jar = await cookies();
  const newKey = jar.get("lbc_new_key")?.value;
  const newHook = jar.get("lbc_new_hook")?.value;
  const [keys, hooks, deliveries] = await Promise.all([
    db.query<{ id: string; name: string; prefix: string; created_at: string; last_used_at: string | null; revoked_at: string | null }>("select id, name, prefix, created_at, last_used_at, revoked_at from api_keys where organization_id = $1 order by created_at desc", [orgId]),
    db.query<{ id: string; url: string; events: string[] }>("select id, url, events from webhooks where organization_id = $1", [orgId]),
    db.query<{ event: string; status_code: number | null; error: string | null; created_at: string; url: string }>(
      "select d.event, d.status_code, d.error, d.created_at, w.url from webhook_deliveries d join webhooks w on w.id = d.webhook_id where w.organization_id = $1 order by d.created_at desc limit 10",
      [orgId],
    ),
  ]);
  const Back = back ? <input type="hidden" name="back" value={back} /> : null;
  const base = appUrl();
  return (
    <div className="flex flex-col gap-4">
      {newKey && <Alert tone="green">Votre nouvelle clé : <code className="break-all font-mono">{newKey}</code><br />Copiez-la maintenant, elle ne sera plus affichée.</Alert>}
      {newHook && <Alert tone="green">Secret de signature du webhook : <code className="break-all font-mono">{newHook}</code><br />Copiez-le maintenant, il ne sera plus affiché.</Alert>}
      {!allowed && keys.some((k) => !k.revoked_at) && <Alert>Vos clés API et webhooks sont <strong>suspendus</strong> (formule actuelle) : rien n&apos;est supprimé, tout se réactive avec la formule Connecté.</Alert>}
      <Card>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display font-semibold">Clés API</h2>
          <ButtonLink href="/api/docs" variant="secondary"><BookOpen aria-hidden className="h-4 w-4" /> Documentation (OpenAPI)</ButtonLink>
        </div>
        <Table
          head={["Nom", "Préfixe", "Créée", "Dernier usage", "État", ""]}
          rows={keys.map((k) => [
            k.name,
            <code key="p">{k.prefix}…</code>,
            dateFr(k.created_at),
            dateFr(k.last_used_at, true),
            k.revoked_at ? <Badge key="b">révoquée</Badge> : allowed ? <Badge key="b" tone="green">active</Badge> : <Badge key="b" tone="orange">suspendue</Badge>,
            k.revoked_at ? "" : <form key="f" action={revokeApiKeyAction}>{Back}<input type="hidden" name="id" value={k.id} /><Button variant="ghost">Révoquer</Button></form>,
          ])}
          empty="Aucune clé."
        />
        <form action={createApiKeyAction} className="mt-3 flex gap-2">
          {Back}
          <label htmlFor="kn" className="sr-only">Nom de la clé</label>
          <Input id="kn" name="name" placeholder="Ex. ERP production" />
          <Button disabled={!allowed}>Créer une clé</Button>
        </form>
        <p className="mt-2 text-xs text-text-3">Seule l&apos;empreinte de la clé est stockée. Rotation : créez une nouvelle clé, mettez à jour le connecteur, puis révoquez l&apos;ancienne.</p>
        <details className="mt-3 text-sm">
          <summary className="cursor-pointer font-medium">Exemple de requête</summary>
          <pre className="mt-2 overflow-x-auto rounded-lg bg-bg-1 p-3 text-xs">{`curl -X POST ${base}/api/v1/lots \\
  -H "Authorization: Bearer <votre clé>" -H "Content-Type: application/json" \\
  -d '{"material":"acier","form":"profilé","estimated_weight_kg":1200,"price_per_t_eur":420,"photos":["https://…/photo.jpg"]}'`}</pre>
        </details>
      </Card>
      <Card>
        <h2 className="mb-3 font-display font-semibold">Webhooks sortants (signés HMAC-SHA256)</h2>
        <ul className="mb-3 flex flex-col gap-2 text-sm">
          {hooks.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
              <span><code>{h.url}</code> — {h.events.join(", ")} {allowed ? <Badge tone="green">actif</Badge> : <Badge tone="orange">en pause</Badge>}</span>
              <form action={deleteWebhookAction}>{Back}<input type="hidden" name="id" value={h.id} /><Button variant="ghost">Supprimer</Button></form>
            </li>
          ))}
          {hooks.length === 0 && <li className="text-text-3">Aucun webhook.</li>}
        </ul>
        <form action={createWebhookAction} className="flex flex-col gap-2 sm:flex-row sm:items-end">
          {Back}
          <Field label="URL HTTPS" htmlFor="u"><Input id="u" name="url" placeholder="https://erp.exemple.fr/webhooks/lbc" /></Field>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="events" value="lot.sold" defaultChecked /> lot.sold</label>
          <label className="flex items-center gap-1 text-sm"><input type="checkbox" name="events" value="payment.released" defaultChecked /> payment.released</label>
          <Button disabled={!allowed}>Ajouter</Button>
        </form>
        <p className="mt-2 text-xs text-text-3">En-tête <code>X-LBC-Signature: t=…,v1=…</code> = HMAC-SHA256(secret, « t.corps »). Refusez les horodatages de plus de 5 minutes.</p>
        {deliveries.length > 0 && <div className="mt-3"><Table head={["Événement", "URL", "Résultat", "Date"]} rows={deliveries.map((d) => [d.event, d.url, d.status_code ? `HTTP ${d.status_code}` : `Échec : ${d.error?.slice(0, 60)}`, dateFr(d.created_at, true)])} /></div>}
      </Card>
    </div>
  );
}
