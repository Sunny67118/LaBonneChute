import { NextResponse } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { getDb } from "@/server/db";

export const dynamic = "force-dynamic";

/** Version des droits de l'organisation active : les onglets ouverts se rafraîchissent quand elle change. */
export async function GET() {
  const ctx = await requireApiOrg();
  if (ctx instanceof NextResponse) return ctx;
  const db = await getDb();
  const r = await db.one<{ v: number }>("select entitlements_version as v from organizations where id = $1", [ctx.org.id]);
  return NextResponse.json({ version: r?.v ?? 0 }, { headers: { "Cache-Control": "no-store" } });
}
