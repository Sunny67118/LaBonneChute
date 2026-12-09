import { NextResponse, type NextRequest } from "next/server";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";

/** Ouvre une notification : la marque comme lue puis redirige vers son lien (chemin interne uniquement). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  const session = await getCtx();
  if (!session?.org) return NextResponse.redirect(new URL("/connexion", req.url));
  const db = await getDb();
  const n = await db.one<{ link: string | null }>(
    "update notifications set read_at = coalesce(read_at, now()) where id = $1 and organization_id = $2 returning link",
    [id, session.org.id],
  );
  const link = n?.link && n.link.startsWith("/") && !n.link.startsWith("//") ? n.link : "/app/notifications";
  return NextResponse.redirect(new URL(link, req.url));
}
