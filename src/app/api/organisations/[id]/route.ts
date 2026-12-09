import { NextResponse, type NextRequest } from "next/server";
import { getPublicProfile } from "@/server/profiles";
import { rateLimit } from "@/server/rate-limit";

/** Profil public (tiroir) : mêmes champs que la page publique, rien de plus. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "local";
  if (!(await rateLimit(`profile:${ip}`, 120, 60))) return NextResponse.json({ error: "Trop de requêtes." }, { status: 429 });
  const p = await getPublicProfile((await params).id);
  if (!p) return NextResponse.json({ error: "Organisation introuvable." }, { status: 404 });
  return NextResponse.json({ profile: p }, { headers: { "Cache-Control": "private, max-age=60" } });
}
