import { defaultMode, requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { AppShell } from "@/components/shell/app-shell";

/** Espace unique connecté : vendeur et acheteur, bascule de mode dans l'en-tête. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  const db = await getDb();
  const [notif, msg] = await Promise.all([
    db.one<{ n: number }>("select count(*)::int as n from notifications where organization_id = $1 and read_at is null", [ctx.org.id]),
    db.one<{ n: number }>(
      `select count(*)::int as n from messages m join lots l on l.id = m.lot_id
       where m.sender_org_id <> $1 and (l.seller_org_id = $1 or m.thread_buyer_org_id = $1) and m.created_at > now() - interval '7 days'`,
      [ctx.org.id],
    ),
  ]);
  return (
    <AppShell
      userName={ctx.user.full_name ?? ""}
      email={ctx.user.email}
      orgName={ctx.org.name}
      orgs={ctx.orgs}
      orgId={ctx.org.id}
      canSell={ctx.org.can_sell}
      canBuy={ctx.org.can_buy}
      plan={ctx.org.plan}
      isAdmin={ctx.user.is_admin}
      unread={notif?.n ?? 0}
      unreadMessages={msg?.n ?? 0}
      defaultMode={defaultMode(ctx.user, ctx.org)}
    >
      {children}
    </AppShell>
  );
}
