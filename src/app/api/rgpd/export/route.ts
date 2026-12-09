import { NextResponse, type NextRequest } from "next/server";
import { getCtx, hasRecentAuth } from "@/server/auth";
import { getDb } from "@/server/db";
import { audit } from "@/server/notify";

/** Export RGPD : données de l'utilisateur et de son organisation (format JSON portable). */
export async function GET(req: NextRequest) {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.redirect(new URL("/connexion", req.url));
  // Export de données : réauthentification récente exigée.
  if (!hasRecentAuth(ctx)) return NextResponse.redirect(new URL(`/reauth?next=${encodeURIComponent("/api/rgpd/export")}`, req.url));
  const db = await getDb();
  const orgId = ctx.org?.id ?? null;
  const q = (sql: string) => (orgId ? db.query(sql, [orgId]) : Promise.resolve([]));
  const data = {
    exported_at: new Date().toISOString(),
    user: await db.one("select id, email, full_name, consent_ai_logging, created_at from users where id = $1", [ctx.user.id]),
    organization: orgId ? await db.one("select * from organizations where id = $1", [orgId]) : null,
    lots: await q("select * from lots where seller_org_id = $1"),
    transactions: await q("select * from transactions where seller_org_id = $1 or buyer_org_id = $1"),
    alerts: await q("select * from buyer_alerts where organization_id = $1"),
    messages: await q("select * from messages where sender_org_id = $1"),
    ratings: await q("select * from ratings where rater_org_id = $1 or rated_org_id = $1"),
    registry: await q("select * from registry_entries where organization_id = $1"),
    documents: await q("select kind, number, sha256, created_at from documents where organization_id = $1"),
    notifications: await q("select * from notifications where organization_id = $1"),
  };
  await audit("rgpd.export", { userId: ctx.user.id, orgId });
  return new NextResponse(JSON.stringify(data, null, 2), { headers: { "Content-Type": "application/json", "Content-Disposition": 'attachment; filename="mes-donnees-la-bonne-chute.json"' } });
}
