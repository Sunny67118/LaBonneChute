import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { rateLimit } from "@/server/rate-limit";
import { toView, uploadPhoto, type PhotoRow } from "@/server/photos";
import { getDb } from "@/server/db";
import { MAX_PHOTO_BYTES } from "@/server/images";
import { toMessage } from "@/server/action-utils";

export const maxDuration = 30;

/**
 * Téléversement d'UNE photo (le client envoie les photos une par une pour afficher la progression).
 * Champ `file` ; `lotId` facultatif pour ajouter directement à un lot existant (après publication).
 */
export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  if (!(await rateLimit(`photo-upload:${ctx.org.id}`, 200, 3600))) return NextResponse.json({ error: "Trop de photos envoyées cette heure-ci. Réessayez plus tard." }, { status: 429 });
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_PHOTO_BYTES + 64 * 1024) return NextResponse.json({ error: "Photo trop lourde (10 Mo maximum)." }, { status: 413 });
  const form = await req.formData().catch(() => null);
  const file = form?.get("file");
  if (!(file instanceof File) || file.size === 0) return NextResponse.json({ error: "Aucune photo reçue." }, { status: 400 });
  if (file.size > MAX_PHOTO_BYTES) return NextResponse.json({ error: "Photo trop lourde (10 Mo maximum)." }, { status: 413 });
  const lotId = String(form?.get("lotId") ?? "") || null;
  try {
    const row = await uploadPhoto(ctx.org.id, ctx.user.id, Buffer.from(await file.arrayBuffer()), { lotId });
    return NextResponse.json({ photo: toView(row) }, { status: 201 });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 422 });
  }
}

/** Photos en attente de l'organisation (reprise d'un brouillon) : `?ids=a,b,c` → URL signées fraîches. */
export async function GET(req: NextRequest) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  const ids = (req.nextUrl.searchParams.get("ids") ?? "").split(",").filter((x) => /^[0-9a-f-]{36}$/i.test(x)).slice(0, 8);
  if (!ids.length) return NextResponse.json({ photos: [] });
  const rows = await (await getDb()).query<PhotoRow>("select * from lot_photos where id = any($1) and organization_id = $2 and lot_id is null", [ids, ctx.org.id]);
  const byId = new Map(rows.map((r) => [r.id, r]));
  return NextResponse.json({ photos: ids.filter((id) => byId.has(id)).map((id) => toView(byId.get(id)!)) });
}
