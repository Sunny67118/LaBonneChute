import { NextResponse, type NextRequest } from "next/server";
import { requireApiOrg } from "@/server/api-auth";
import { rateLimit } from "@/server/rate-limit";
import { threadReactions, toggleReaction } from "@/server/reactions";
import { toMessage } from "@/server/action-utils";

/** Réactions d'un fil : `?lot=&buyer=` (participants uniquement, sinon objet vide). */
export async function GET(req: NextRequest) {
  const ctx = await requireApiOrg({});
  if (ctx instanceof NextResponse) return ctx;
  const sp = req.nextUrl.searchParams;
  const reactions = await threadReactions({ userId: ctx.user.id, orgId: ctx.org.id }, sp.get("lot") ?? "", sp.get("buyer") ?? "");
  return NextResponse.json({ reactions }, { headers: { "Cache-Control": "no-store" } });
}

/** Bascule d'une réaction : `{ messageId, emoji }`. Emoji vérifié contre la liste blanche. */
export async function POST(req: NextRequest) {
  const ctx = await requireApiOrg({});
  if (ctx instanceof NextResponse) return ctx;
  if (!(await rateLimit(`reaction:${ctx.user.id}`, 120, 60))) return NextResponse.json({ error: "Trop de réactions, patientez un instant." }, { status: 429 });
  const body = (await req.json().catch(() => null)) as { messageId?: unknown; emoji?: unknown } | null;
  try {
    const r = await toggleReaction({ userId: ctx.user.id, orgId: ctx.org.id }, String(body?.messageId ?? ""), body?.emoji);
    const reactions = await threadReactions({ userId: ctx.user.id, orgId: ctx.org.id }, r.thread.lot_id, r.thread.thread_buyer_org_id);
    return NextResponse.json({ added: r.added, reactions });
  } catch (e) {
    return NextResponse.json({ error: toMessage(e) }, { status: 422 });
  }
}
