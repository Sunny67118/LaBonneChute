"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { getCtx, requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { audit } from "@/server/notify";
import { str } from "@/server/action-utils";

/** Active la vente ou l'achat pour l'organisation (en un clic), puis ouvre le mode correspondant. */
export async function activateSideAction(fd: FormData) {
  const ctx = await requireOrg();
  const side = str(fd, "side") === "buy" ? "buy" : "sell";
  const db = await getDb();
  await db.query(`update organizations set ${side === "sell" ? "can_sell" : "can_buy"} = true, updated_at = now() where id = $1`, [ctx.org.id]);
  await db.query("update users set last_mode = $2 where id = $1", [ctx.user.id, side]);
  await audit(side === "sell" ? "org.enable_sell" : "org.enable_buy", { userId: ctx.user.id, orgId: ctx.org.id });
  redirect(side === "sell" ? "/app/vendre?ok=" + encodeURIComponent("Vente activée : déclarez votre premier lot.") : "/app/acheter?ok=" + encodeURIComponent("Achat activé : trouvez de la matière près de chez vous."));
}

/** Thème d'affichage : Système / Sombre / Clair (cookie, aucune donnée personnelle). */
export type ThemePref = "system" | "dark" | "light";
const asTheme = (v: unknown): ThemePref => (v === "light" || v === "system" ? v : "dark");

/** Thème : un seul réglage par utilisateur (base) + cookie (rendu serveur sans scintillement). */
export async function saveThemeAction(theme: ThemePref): Promise<ThemePref> {
  const t = asTheme(theme);
  (await cookies()).set("lbc_theme", t, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax", httpOnly: false });
  const ctx = await getCtx();
  if (ctx) await (await getDb()).query("update users set theme = $2 where id = $1", [ctx.user.id, t]);
  return t;
}

export async function setThemeAction(fd: FormData) {
  await saveThemeAction(asTheme(str(fd, "theme")));
  redirect("/app/compte?ok=" + encodeURIComponent("Thème enregistré."));
}

/** Ajoute ou retire un lot des favoris (mode Acheter). Renvoie l'état final. */
export async function toggleFavoriteAction(lotId: string): Promise<boolean> {
  const ctx = await requireOrg();
  const db = await getDb();
  const del = await db.query<{ lot_id: string }>("delete from favorites where organization_id = $1 and lot_id = $2 returning lot_id", [ctx.org.id, lotId]);
  if (del.length > 0) return false;
  const own = await db.one<{ seller_org_id: string }>("select seller_org_id from lots where id = $1", [lotId]);
  if (!own || own.seller_org_id === ctx.org.id) return false;
  await db.query("insert into favorites(organization_id, lot_id) values ($1, $2) on conflict do nothing", [ctx.org.id, lotId]);
  return true;
}
