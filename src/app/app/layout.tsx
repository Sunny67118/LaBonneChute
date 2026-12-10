import { cookies } from "next/headers";
import Link from "next/link";
import { defaultMode, requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { AppShell } from "@/components/shell/app-shell";
import { getEntitlements } from "@/server/entitlements";
import { EntitlementsWatcher } from "@/components/billing/entitlements-watcher";

/** Espace unique connecté : vendeur et acheteur, bascule de mode dans l'en-tête. */
export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  const db = await getDb();
  const [notif, msg, ent] = await Promise.all([
    db.one<{ n: number }>("select count(*)::int as n from notifications where organization_id = $1 and read_at is null", [ctx.org.id]),
    db.one<{ n: number }>(
      `select count(*)::int as n from messages m join lots l on l.id = m.lot_id
       where m.sender_org_id <> $1 and (l.seller_org_id = $1 or m.thread_buyer_org_id = $1) and m.created_at > now() - interval '7 days'`,
      [ctx.org.id],
    ),
    getEntitlements(ctx.org),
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
      plan={ent.plan}
      canForecast={ent.canForecast}
      isAdmin={ctx.user.is_admin}
      unread={notif?.n ?? 0}
      unreadMessages={msg?.n ?? 0}
      defaultMode={defaultMode(ctx.user, ctx.org)}
      theme={themeOf((await cookies()).get("lbc_theme")?.value)}
    >
      <EntitlementsWatcher version={ctx.org.entitlements_version ?? 0} />
      {ent.inGrace && (
        <p role="alert" className="mb-4 rounded-xl border border-danger/40 bg-danger/10 px-4 py-2 text-sm">
          Paiement de l&apos;abonnement refusé : régularisez avant le {new Date(ent.graceUntil!).toLocaleDateString("fr-FR")} pour garder votre formule.{" "}
          <Link href="/app/abonnement" className="font-semibold underline">Mettre à jour</Link>
        </p>
      )}
      {children}
    </AppShell>
  );
}

const themeOf = (v?: string) => (v === "dark" || v === "system" ? v : "light");
