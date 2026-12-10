import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { embedToken, getLocalEmbedder, semanticSearchEnabled } from "@/server/search/embedder";
import { indexPublishedLots } from "@/server/search/semantic";
import { getDb } from "@/server/db";

// Fonction dédiée au modèle de recherche (seule à embarquer le moteur ONNX, voir next.config.ts).
export const maxDuration = 60;

/** Calcul de vecteurs, réservé aux appels internes signés. Corps : `{ texts: string[], kind: "query" | "passage", index?: true }`. */
export async function POST(req: NextRequest) {
  const given = Buffer.from(req.headers.get("x-embed-token") ?? "");
  const expected = Buffer.from(embedToken());
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return NextResponse.json({ error: "Non autorisé" }, { status: 401 });
  if (!semanticSearchEnabled()) return NextResponse.json({ error: "Recherche intelligente désactivée" }, { status: 503 });
  const body = (await req.json().catch(() => null)) as { texts?: unknown; kind?: unknown; index?: unknown } | null;
  const texts = Array.isArray(body?.texts) ? body.texts : null;
  const kind = body?.kind === "passage" ? "passage" : body?.kind === "query" ? "query" : null;
  if (!texts || !kind || texts.length > 512 || texts.some((t) => typeof t !== "string" || t.length > 2000))
    return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const emb = await getLocalEmbedder();
  // Réveil depuis le catalogue : on en profite pour indexer les lots publiés (vecteurs manquants ou périmés).
  if (body?.index === true) await indexPublishedLots(emb, await getDb());
  const vectors = texts.length ? await emb.embed(texts as string[], kind) : [];
  return NextResponse.json(
    { model: emb.model, vectors: vectors.map((v) => Array.from(v, (x) => Math.round(x * 1e6) / 1e6)) },
    { headers: { "Cache-Control": "no-store" } },
  );
}
