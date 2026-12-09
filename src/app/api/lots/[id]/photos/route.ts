import { NextResponse, type NextRequest } from "next/server";
import { revalidatePath } from "next/cache";
import { requireApiOrg } from "@/server/api-auth";
import { reorderPhotos } from "@/server/photos";
import { toMessage } from "@/server/action-utils";

/** Nouvel ordre des photos d'un lot : `{ "ids": [...] }` — la première devient la photo de couverture. */
export async function PUT(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await requireApiOrg({ sell: true });
  if (ctx instanceof NextResponse) return ctx;
  const { id } = await params;
  const body = (await req.json().catch(() => null)) as { ids?: unknown } | null;
  const ids = Array.isArray(body?.ids) ? body.ids.filter((x): x is string => typeof x === "string") : [];
  try {
    await reorderPhotos(ctx.org.id, id, ids);
    revalidatePath(`/app/vendre/lots/${id}`);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 422 });
  }
}
