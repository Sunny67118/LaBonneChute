import { NextResponse, type NextRequest } from "next/server";
import { consumeMagicLink, createSession } from "@/server/auth";
import { getDb } from "@/server/db";

export async function GET(req: NextRequest, ctx: { params: Promise<{ token: string }> }) {
  const { token } = await ctx.params;
  const email = await consumeMagicLink(token);
  const next = req.nextUrl.searchParams.get("next") ?? "/tableau-de-bord";
  const safe = next.startsWith("/") && !next.startsWith("//") ? next : "/tableau-de-bord";
  if (!email) return NextResponse.redirect(new URL("/connexion?erreur=" + encodeURIComponent("Lien expiré ou déjà utilisé."), req.url));
  const db = await getDb();
  const u = await db.one<{ id: string }>("select id from users where email = $1", [email]);
  if (!u) return NextResponse.redirect(new URL("/connexion", req.url));
  await createSession(u.id);
  return NextResponse.redirect(new URL(safe, req.url));
}
