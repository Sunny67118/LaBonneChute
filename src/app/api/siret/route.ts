import { NextResponse, type NextRequest } from "next/server";
import { isValidSiret, lookupSiret } from "@/server/public-apis";
import { rateLimit } from "@/server/rate-limit";

/** Pré-remplissage de l'inscription depuis le SIRET (annuaire public des entreprises). */
export async function GET(req: NextRequest) {
  const siret = (req.nextUrl.searchParams.get("siret") ?? "").replace(/\s/g, "");
  if (!isValidSiret(siret)) return NextResponse.json({ error: "SIRET invalide" }, { status: 400 });
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0] ?? "local";
  if (!(await rateLimit(`siret:${ip}`, 30, 600))) return NextResponse.json({ error: "Trop de requêtes" }, { status: 429 });
  const info = await lookupSiret(siret);
  if (!info) return NextResponse.json({ found: false });
  return NextResponse.json({ found: true, ...info });
}
