import { NextResponse } from "next/server";
import { z } from "zod";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { rateLimit } from "@/server/rate-limit";
import { notifyTeam } from "@/server/agent/actions";
import { clientKey, PageContextSchema } from "@/server/agent/session";
import { maskSensitive } from "@/lib/agent/guard";

export const dynamic = "force-dynamic";

const Schema = z.object({
  summary: z.string().trim().min(5).max(2000),
  email: z.email().max(200).optional(),
  page: PageContextSchema,
  conversationId: z.uuid().nullable().optional(),
  consent: z.literal(true, { message: "Accord requis pour joindre le contexte." }),
});

/** « Parler à un humain » : formulaire pré-rempli, envoyé après accord explicite de l'utilisateur. */
export async function POST(req: Request) {
  const p = Schema.safeParse(await req.json().catch(() => null));
  if (!p.success) return NextResponse.json({ error: p.error.issues[0]?.message ?? "Requête invalide" }, { status: 400 });
  const ctx = await getCtx();
  if (!(await rateLimit(`agent:support:${ctx?.user.id ?? clientKey(req)}`, 5, 3600))) return NextResponse.json({ error: "Trop de demandes, réessayez plus tard." }, { status: 429 });
  if (!ctx && !p.data.email) return NextResponse.json({ error: "Indiquez une adresse e-mail pour être recontacté." }, { status: 400 });
  const db = await getDb();
  const own = ctx && p.data.conversationId ? await db.one("select 1 from agent_conversations where id = $1 and user_id = $2", [p.data.conversationId, ctx.user.id]) : null;
  const summary = maskSensitive(p.data.summary).text;
  const r = await db.one<{ id: string }>(
    "insert into support_tickets(user_id, organization_id, email, summary, context, conversation_id, initiated_by) values ($1,$2,$3,$4,$5,$6,'user') returning id",
    [ctx?.user.id ?? null, ctx?.org?.id ?? null, ctx ? ctx.user.email : p.data.email!, summary, JSON.stringify({ path: p.data.page.path ?? null, mode: p.data.page.mode ?? null }), own ? p.data.conversationId : null],
  );
  if (own) await db.query("update agent_conversations set share_allowed = true where id = $1", [p.data.conversationId]);
  await notifyTeam(r!.id, summary, p.data.page.path ?? null);
  return NextResponse.json({ ok: true });
}
