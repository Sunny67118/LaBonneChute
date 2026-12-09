import "server-only";
import { getDb, type Queryable } from "./db";
import { log } from "./log";

/** Journal d'audit des actions sensibles. */
export async function audit(
  action: string,
  opts: { userId?: string | null; orgId?: string | null; targetType?: string; targetId?: string; details?: unknown; q?: Queryable } = {},
) {
  const db = opts.q ?? (await getDb());
  await db.query(
    "insert into audit_log(actor_user_id, organization_id, action, target_type, target_id, details) values ($1,$2,$3,$4,$5,$6)",
    [opts.userId ?? null, opts.orgId ?? null, action, opts.targetType ?? null, opts.targetId ?? null, opts.details ? JSON.stringify(opts.details) : null],
  );
}

/** Notification in-app (+ e-mail aux membres de l'organisation si demandé). */
/** Rattache une notification au mode Vendre / Acheter (filtre du centre de notifications). */
export function notificationScope(link?: string | null): "sell" | "buy" | "system" {
  if (!link) return "system";
  if (link.startsWith("/app/vendre")) return "sell";
  if (link.startsWith("/app/acheter") || link.startsWith("/catalogue")) return "buy";
  return "system";
}

export async function notify(
  orgId: string,
  n: { kind: string; title: string; body?: string; link?: string; email?: boolean; scope?: "sell" | "buy" | "system" },
  q?: Queryable,
) {
  const db = q ?? (await getDb());
  await db.query("insert into notifications(organization_id, kind, title, body, link, scope) values ($1,$2,$3,$4,$5,$6)", [
    orgId,
    n.kind,
    n.title,
    n.body ?? null,
    n.link ?? null,
    n.scope ?? notificationScope(n.link),
  ]);
  if (n.email) {
    const members = await db.query<{ email: string }>(
      "select u.email from memberships m join users u on u.id = m.user_id where m.organization_id = $1",
      [orgId],
    );
    for (const m of members) {
      await sendEmail(m.email, n.title, emailLayout(n.title, n.body ?? "", n.link), db);
    }
  }
}

const appUrl = () => process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

export function emailLayout(title: string, body: string, link?: string) {
  const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
  return `<!doctype html><html lang="fr"><body style="font-family:Arial,sans-serif;background:#f4f5f6;padding:24px">
  <div style="max-width:560px;margin:auto;background:#fff;border-radius:12px;padding:24px;border-top:6px solid #1f8a4c">
    <p style="margin:0 0 12px"><img src="${appUrl()}/brand/email-banner.png" width="200" alt="La Bonne Chute" style="display:block;width:200px;height:auto;border:0"></p>
    <h1 style="font-size:20px;color:#24292f">${esc(title)}</h1>
    <p style="color:#444;line-height:1.5">${esc(body).replace(/\n/g, "<br>")}</p>
    ${link ? `<p><a href="${appUrl()}${link}" style="display:inline-block;background:#e8590c;color:#fff;padding:12px 18px;border-radius:8px;text-decoration:none;font-weight:bold">Ouvrir dans l'application</a></p>` : ""}
    <p style="color:#888;font-size:12px;margin-top:24px">Projet étudiant — tarifs indicatifs. Vous recevez cet e-mail car vous avez un compte La Bonne Chute.</p>
  </div></body></html>`;
}

/**
 * Envoi d'e-mail : Resend si RESEND_API_KEY, sinon mode dégradé (console + table email_outbox
 * consultable dans l'admin → « E-mails envoyés »).
 */
export async function sendEmail(to: string, subject: string, html: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const key = process.env.RESEND_API_KEY;
  let provider = "console";
  let status = "logged";
  if (key) {
    provider = "resend";
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
        body: JSON.stringify({ from: process.env.EMAIL_FROM ?? "La Bonne Chute <noreply@example.com>", to, subject, html }),
      });
      status = res.ok ? "sent" : `error_${res.status}`;
    } catch (e) {
      status = "error";
      log.error("email.send_failed", { to, error: String(e) });
    }
  } else {
    log.info("email.console", { to, subject });
  }
  await db.query("insert into email_outbox(to_email, subject, html, provider, status) values ($1,$2,$3,$4,$5)", [
    to,
    subject,
    html,
    provider,
    status,
  ]);
}
