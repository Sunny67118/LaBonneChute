import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { SideLocked } from "@/components/shell/side-locked";

/** Mode Vendre : mémorise la préférence ; les droits restent portés par can_sell. */
export default async function SellLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireOrg();
  if (!ctx.org.can_sell) return <SideLocked side="sell" />;
  if (ctx.user.last_mode !== "sell") await (await getDb()).query("update users set last_mode = 'sell' where id = $1", [ctx.user.id]);
  return children;
}
