import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { analyzeLotPhotos, MAX_ANALYSIS_PHOTOS } from "@/server/ai";
import { getFile } from "@/server/storage";
import { getDb } from "@/server/db";
import { getNumber } from "@/server/settings";
import { rateLimit } from "@/server/rate-limit";
import type { PhotoRow } from "@/server/photos";

export const maxDuration = 60;

/**
 * Analyse des photos déjà téléversées : `{ photoIds: string[], context?: string }`.
 * Au plus 6 photos (les mieux exposées et les plus nettes d'abord, ordre conservé sinon), variante 1600 px sans métadonnées.
 * Relancer avec un autre jeu de photos refait l'analyse ; le même jeu est servi depuis le cache.
 */
export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await rateLimit(`ai:${ctx.org.id}`, 30, 3600))) return NextResponse.json({ error: "Trop d'analyses cette heure-ci. Réessayez plus tard." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { photoIds?: unknown; context?: unknown } | null;
  const ids = (Array.isArray(body?.photoIds) ? body.photoIds : []).filter((x): x is string => typeof x === "string" && /^[0-9a-f-]{36}$/i.test(x)).slice(0, 8);
  if (ids.length === 0) return NextResponse.json({ error: "Ajoutez au moins une photo." }, { status: 400 });
  const context = String(body?.context ?? "").slice(0, 500);
  const db = await getDb();
  const rows = await db.query<PhotoRow>("select * from lot_photos where id = any($1) and organization_id = $2", [ids, ctx.org.id]);
  if (rows.length === 0) return NextResponse.json({ error: "Photos introuvables : rechargez-les." }, { status: 404 });
  const ordered = ids.map((id) => rows.find((r) => r.id === id)).filter((r): r is PhotoRow => !!r);
  const quality = (r: PhotoRow) => (r.hints?.dark ? 1 : 0) + (r.hints?.blurry ? 1 : 0);
  const chosen = ordered
    .map((r, i) => ({ r, i }))
    .sort((a, b) => quality(a.r) - quality(b.r) || a.i - b.i)
    .slice(0, MAX_ANALYSIS_PHOTOS)
    .sort((a, b) => a.i - b.i)
    .map((x) => x.r);
  const photos = await Promise.all(
    chosen.map(async (r) => ({ hash: r.content_hash ?? r.id, data: await getFile(r.base_key ? `${r.base_key}-1600.webp` : r.storage_path), mediaType: "image/webp" as const })),
  );
  const result = await analyzeLotPhotos(photos, context, { orgId: ctx.org.id, userId: ctx.user.id });

  // Journal de précision (consentement existant) : la correction finale est ajoutée à la publication.
  let predictionId: string | null = null;
  const consent = await db.one<{ c: boolean }>("select consent_ai_logging as c from users where id = $1", [ctx.user.id]);
  if (consent?.c && result.provider !== "manuel") {
    const r = await db.one<{ id: string }>("insert into ai_predictions(organization_id, provider, model, output, photo_hashes) values ($1,$2,$3,$4,$5) returning id", [
      ctx.org.id,
      result.provider,
      result.model,
      JSON.stringify(result.prediction),
      photos.map((p) => p.hash),
    ]);
    predictionId = r?.id ?? null;
  }
  return NextResponse.json({
    prediction: result.prediction,
    provider: result.provider,
    cached: result.cached,
    notice: result.notice,
    analysedPhotoIds: chosen.map((r) => r.id),
    predictionId,
    threshold: await getNumber("ai_confidence_threshold"),
  });
}
