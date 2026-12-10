import { NextResponse, type NextRequest } from "next/server";
import { z } from "zod";
import { getDb } from "@/server/db";
import { specSheetPdf } from "@/server/spec-pdf";
import { rateLimit } from "@/server/rate-limit";

/** Fiche technique PDF d'un lot publié (téléchargeable avant achat). `?v=` : une version précise de la fiche. */
export async function GET(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) return NextResponse.json({ error: "Lot introuvable" }, { status: 404 });
  const ip = (req.headers.get("x-forwarded-for") ?? "local").split(",")[0].trim();
  if (!(await rateLimit(`fiche-pdf:${ip}`, 60, 3600))) return NextResponse.json({ error: "Trop de demandes" }, { status: 429 });
  const v = Number(req.nextUrl.searchParams.get("v"));
  const pdf = await specSheetPdf(id, await getDb(), { version: Number.isInteger(v) && v > 0 ? v : undefined });
  if (!pdf) return NextResponse.json({ error: "Lot introuvable" }, { status: 404 });
  return new NextResponse(new Uint8Array(pdf.bytes), {
    headers: {
      "Content-Type": "application/pdf",
      "Content-Disposition": `inline; filename="${pdf.filename}"`,
      "Cache-Control": "private, max-age=60",
    },
  });
}
