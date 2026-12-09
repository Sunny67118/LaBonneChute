import { NextResponse } from "next/server";
import { getCtx } from "@/server/auth";

/** Prolonge la session active (mise à jour de last_seen_at par getCtx) ; 401 si elle a expiré. */
export async function GET() {
  const ctx = await getCtx();
  return NextResponse.json({ ok: !!ctx }, { status: ctx ? 200 : 401, headers: { "Cache-Control": "no-store" } });
}
