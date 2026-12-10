import { NextResponse } from "next/server";
import { z } from "zod";
import { getCtx } from "@/server/auth";
import { rateLimit } from "@/server/rate-limit";
import { recordFeedback } from "@/server/agent/store";
import { maskSensitive } from "@/lib/agent/guard";
import { clientKey } from "@/server/agent/session";

export const dynamic = "force-dynamic";

const Schema = z.object({ messageId: z.uuid().nullable().optional(), rating: z.union([z.literal(1), z.literal(-1)]), comment: z.string().trim().max(500).optional() });

/** POST /api/agent/feedback — pouce haut / bas + commentaire facultatif (masqué). */
export async function POST(req: Request) {
  const p = Schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const ctx = await getCtx();
  if (!(await rateLimit(`agent:fb:${ctx?.user.id ?? clientKey(req)}`, 30, 3600))) return NextResponse.json({ error: "Trop de demandes" }, { status: 429 });
  const comment = p.data.comment ? maskSensitive(p.data.comment).text : null;
  if (ctx && p.data.messageId) await recordFeedback(ctx.user.id, p.data.messageId, p.data.rating, comment);
  else await recordFeedback(null, "", p.data.rating, null);
  return NextResponse.json({ ok: true });
}
