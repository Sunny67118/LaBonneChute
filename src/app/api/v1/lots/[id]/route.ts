import { NextResponse, type NextRequest } from "next/server";
import { apiRoute, publicLot } from "@/server/api-v1";
import { getDb } from "@/server/db";

export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const { id } = await ctx.params;
  return apiRoute(async (_r, org) => {
    if (!/^[0-9a-f-]{36}$/i.test(id)) return NextResponse.json({ error: { code: "not_found", message: "Lot introuvable" } }, { status: 404 });
    const lot = await (await getDb()).one("select * from lots where id = $1 and seller_org_id = $2", [id, org.id]);
    if (!lot) return NextResponse.json({ error: { code: "not_found", message: "Lot introuvable" } }, { status: 404 });
    return NextResponse.json({ data: publicLot(lot) });
  })(req);
}
