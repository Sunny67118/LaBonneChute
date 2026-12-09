import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { deletePhoto, rotatePhoto, toView } from "@/server/photos";
import { toMessage } from "@/server/action-utils";

/** Suppression d'une photo de l'organisation (en attente ou rattachée à un lot modifiable). */
export async function DELETE(_req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  try {
    await deletePhoto(ctx.org.id, ctx.user.id, (await params).id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 422 });
  }
}

/** Rotation : `{ "rotate": 90 | 180 | 270 }`. */
export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  const body = (await req.json().catch(() => null)) as { rotate?: number } | null;
  try {
    const row = await rotatePhoto(ctx.org.id, (await params).id, Number(body?.rotate));
    return NextResponse.json({ photo: toView(row) });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 422 });
  }
}
