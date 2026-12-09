import "server-only";
import { getDb, type Queryable } from "./db";
import { hmac } from "./crypto";
import { log } from "./log";
import { getEntitlements } from "./entitlements";
import { assertPublicWebhookUrl } from "./net-guard";

/**
 * Webhooks sortants signés (HMAC-SHA256).
 * En-tête : X-LBC-Signature: t=<timestamp>,v1=<hex hmac(secret, `${t}.${body}`)>
 * Vérification côté client : recalculer le HMAC avec le secret du webhook et comparer.
 */
export function signPayload(secretKey: string, body: string, t = Math.floor(Date.now() / 1000)) {
  return `t=${t},v1=${hmac(`${t}.${body}`, secretKey)}`;
}

export async function emitWebhook(orgId: string, event: string, data: Record<string, unknown>, q?: Queryable) {
  const db = q ?? (await getDb());
  // Formule descendue : webhooks en pause (configuration conservée, reprise automatique à la remontée).
  if (!(await getEntitlements(orgId, db)).canUseWebhooks) return;
  const hooks = await db.query<{ id: string; url: string; secret: string }>(
    "select id, url, secret from webhooks where organization_id = $1 and active and $2 = any(events)",
    [orgId, event],
  );
  for (const h of hooks) {
    const payload = { id: crypto.randomUUID(), event, created_at: new Date().toISOString(), data };
    const body = JSON.stringify(payload);
    let status: number | null = null;
    let error: string | null = null;
    try {
      // Re-vérifié à chaque envoi : le DNS a pu changer depuis l'enregistrement (DNS rebinding).
      await assertPublicWebhookUrl(h.url);
      const res = await fetch(h.url, {
        redirect: "error",
        method: "POST",
        headers: { "Content-Type": "application/json", "X-LBC-Event": event, "X-LBC-Signature": signPayload(h.secret, body) },
        body,
        signal: AbortSignal.timeout(5000),
      });
      status = res.status;
    } catch (e) {
      error = String(e);
      log.warn("webhook.delivery_failed", { webhookId: h.id, event, error });
    }
    await db.query("insert into webhook_deliveries(webhook_id, event, payload, status_code, error) values ($1,$2,$3,$4,$5)", [
      h.id,
      event,
      body,
      status,
      error,
    ]);
  }
}
