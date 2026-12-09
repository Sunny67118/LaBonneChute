import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { recognizePhotos } from "@/server/ai";
import { MAX_UPLOAD_BYTES, putFile, signedUrl, sniffMime } from "@/server/storage";
import { getDb } from "@/server/db";
import { getNumber } from "@/server/settings";
import { rateLimit } from "@/server/rate-limit";

export const maxDuration = 60;

/** Reçoit 1 à 5 photos, les stocke (privé) et renvoie la proposition de l'IA (ou le mode dégradé). */
export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await rateLimit(`ai:${ctx.org.id}`, 30, 3600))) return NextResponse.json({ error: "Trop d'analyses cette heure-ci. Réessayez plus tard." }, { status: 429 });
  const form = await req.formData();
  const files = form.getAll("photos").filter((f): f is File => f instanceof File && f.size > 0);
  if (files.length === 0) return NextResponse.json({ error: "Ajoutez au moins une photo." }, { status: 400 });
  if (files.length > 5) return NextResponse.json({ error: "5 photos maximum." }, { status: 400 });
  const context = String(form.get("context") ?? "").slice(0, 500);
  const images: { base64: string; mediaType: "image/jpeg" | "image/png" | "image/webp" }[] = [];
  const paths: string[] = [];
  for (const f of files) {
    if (f.size > MAX_UPLOAD_BYTES) return NextResponse.json({ error: `Photo trop lourde (8 Mo max) : ${f.name}` }, { status: 400 });
    const buf = Buffer.from(await f.arrayBuffer());
    const mime = sniffMime(buf);
    if (!mime || !mime.startsWith("image/")) return NextResponse.json({ error: `Format non pris en charge : ${f.name} (JPEG, PNG, WebP ou HEIC)` }, { status: 400 });
    const ext = mime.split("/")[1].replace("jpeg", "jpg");
    paths.push(await putFile(`lot-photos/${ctx.org.id}`, buf, ext, mime));
    if (mime === "image/jpeg" || mime === "image/png" || mime === "image/webp") images.push({ base64: buf.toString("base64"), mediaType: mime });
  }
  const result = await recognizePhotos(images, context);
  const db = await getDb();
  let predictionId: string | null = null;
  const consent = await db.one<{ c: boolean }>("select consent_ai_logging as c from users where id = $1", [ctx.user.id]);
  if (consent?.c) {
    const r = await db.one<{ id: string }>("insert into ai_predictions(organization_id, provider, output) values ($1,$2,$3) returning id", [ctx.org.id, result.provider, JSON.stringify(result.prediction)]);
    predictionId = r?.id ?? null;
  }
  return NextResponse.json({
    ...result,
    predictionId,
    threshold: await getNumber("ai_confidence_threshold"),
    photos: paths.map((p) => ({ path: p, url: signedUrl(p) })),
  });
}
