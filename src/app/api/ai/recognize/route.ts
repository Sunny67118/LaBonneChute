import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { recognizePhotos } from "@/server/ai";
import { getFile } from "@/server/storage";
import { getDb } from "@/server/db";
import { getNumber } from "@/server/settings";
import { rateLimit } from "@/server/rate-limit";
import type { PhotoRow } from "@/server/photos";

export const maxDuration = 60;

/** Analyse des photos déjà téléversées (1 à 6, variante 1600 px) : `{ photoIds: string[], context?: string }`. */
export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await rateLimit(`ai:${ctx.org.id}`, 30, 3600))) return NextResponse.json({ error: "Trop d'analyses cette heure-ci. Réessayez plus tard." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { photoIds?: unknown; context?: unknown } | null;
  const ids = (Array.isArray(body?.photoIds) ? body.photoIds : []).filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 6);
  if (ids.length === 0) return NextResponse.json({ error: "Ajoutez au moins une photo." }, { status: 400 });
  const context = String(body?.context ?? "").slice(0, 500);
  const db = await getDb();
  const rows = await db.query<PhotoRow>("select * from lot_photos where id = any($1) and organization_id = $2", [ids, ctx.org.id]);
  if (rows.length === 0) return NextResponse.json({ error: "Photos introuvables : rechargez-les." }, { status: 404 });
  const ordered = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is PhotoRow => !!r);
  const images = await Promise.all(
    ordered.map(async (r) => ({ base64: (await getFile(r.base_key ? `${r.base_key}-1600.webp` : r.storage_path)).toString("base64"), mediaType: "image/webp" as const })),
  );
  const result = await recognizePhotos(images, context);
  let predictionId: string | null = null;
  const consent = await db.one<{ c: boolean }>("select consent_ai_logging as c from users where id = $1", [ctx.user.id]);
  if (consent?.c) {
    const r = await db.one<{ id: string }>("insert into ai_predictions(organization_id, provider, output) values ($1,$2,$3) returning id", [ctx.org.id, result.provider, JSON.stringify(result.prediction)]);
    predictionId = r?.id ?? null;
  }
  return NextResponse.json({ ...result, predictionId, threshold: await getNumber("ai_confidence_threshold") });
}
