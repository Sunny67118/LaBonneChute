import { NextResponse } from "next/server";
import { getDb } from "@/server/db";

export async function GET() {
  try {
    const db = await getDb();
    await db.query("select 1");
    return NextResponse.json({ status: "ok", db: db.driver, time: new Date().toISOString() });
  } catch {
    return NextResponse.json({ status: "degraded" }, { status: 503 });
  }
}
