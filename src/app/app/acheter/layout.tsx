import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { SideLocked } from "@/components/shell/side-locked";

/** Mode Acheter : mémorise la préférence ; les droits restent portés par can_buy. */
export default async function BuyLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  if (!ctx.org.can_buy) return <SideLocked side="buy" />;
  if (ctx.user.last_mode !== "buy") await (await getDb()).query("update users set last_mode = 'buy' where id = $1", [ctx.user.id]);
  return children;
}
