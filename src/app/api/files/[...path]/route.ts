import { NextResponse, type NextRequest } from "next/server";
import { getFile, verifySignature } from "@/server/storage";

/** Fichiers privés servis uniquement via URL signée (HMAC + expiration). */
export async function GET(req: NextRequest, ctx: { params: Promise<{ path: string[] }> }) {
  const { path } = await ctx.params;
  const key = path.map(decodeURIComponent).join("/");
  if (!verifySignature(key, req.nextUrl.searchParams.get("exp"), req.nextUrl.searchParams.get("sig")))
    return NextResponse.json({ error: "Lien expiré ou invalide" }, { status: 403 });
  try {
    const buf = await getFile(key);
    const ext = key.split(".").pop() ?? "";
    const type = { pdf: "application/pdf", jpg: "image/jpeg", png: "image/png", webp: "image/webp", avif: "image/avif", heic: "image/heic" }[ext] ?? "application/octet-stream";
    return new NextResponse(new Uint8Array(buf), {
      headers: { "Content-Type": type, "Cache-Control": "private, max-age=3600, immutable", "X-Content-Type-Options": "nosniff", "Content-Disposition": ext === "pdf" ? `inline; filename="${key.split("/").pop()}"` : "inline" },
    });
  } catch {
    return NextResponse.json({ error: "Fichier introuvable" }, { status: 404 });
  }
}
