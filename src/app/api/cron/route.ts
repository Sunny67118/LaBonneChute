import { NextResponse, type NextRequest } from "next/server";
import { runCron } from "@/server/cron";
import { safeEqual } from "@/server/crypto";

export const maxDuration = 300;

/** Appelé par Vercel Cron (en-tête Authorization: Bearer CRON_SECRET). */
export async function GET(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization") ?? "";
  if (!secret || !safeEqual(auth, `Bearer ${secret}`)) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  return NextResponse.json(await runCron());
}
