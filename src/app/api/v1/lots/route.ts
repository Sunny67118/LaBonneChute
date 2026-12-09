import { NextResponse } from "next/server";
import { apiRoute, publicLot } from "@/server/api-v1";
import { getDb } from "@/server/db";
import { createLot } from "@/server/lots";

export const GET = apiRoute(async (req, org) => {
  const sp = req.nextUrl.searchParams;
  const limit = Math.min(100, Math.max(1, Number(sp.get("limit") ?? 50)));
  const offset = Math.max(0, Number(sp.get("offset") ?? 0));
  const status = sp.get("status");
  const db = await getDb();
  const rows = await db.query(
    `select * from lots where seller_org_id = $1 ${status ? "and status = $4" : ""} order by created_at desc limit $2 offset $3`,
    status ? [org.id, limit, offset, status] : [org.id, limit, offset],
  );
  return NextResponse.json({ data: rows.map(publicLot), limit, offset });
});

export const POST = apiRoute(async (req, org) => {
  const body = await req.json().catch(() => null);
  if (!body || typeof body !== "object") throw new Error("Corps JSON attendu.");
  const lot = await createLot(org.id, { publish: true, ...body }, { source: "api" });
  return NextResponse.json({ data: publicLot(lot as unknown as Record<string, unknown>) }, { status: 201 });
});
