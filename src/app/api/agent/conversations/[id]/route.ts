import { NextResponse } from "next/server";
import { z } from "zod";
import { getCtx } from "@/server/auth";
import { conversationMessages, deleteConversation, setSharing } from "@/server/agent/store";

export const dynamic = "force-dynamic";

const Id = z.uuid();

/** Une conversation de l'utilisateur connecté (jamais celle d'un autre). */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const id = Id.safeParse((await params).id);
  if (!ctx || !id.success) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  const messages = await conversationMessages(ctx.user.id, id.data);
  if (!messages) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json({ messages }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const id = Id.safeParse((await params).id);
  if (!ctx || !id.success) return NextResponse.json({ error: "Introuvable" }, { status: 404 });
  return NextResponse.json({ deleted: await deleteConversation(ctx.user.id, id.data) });
}

/** PATCH { share: boolean } : autoriser l'équipe à consulter cette conversation. */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const ctx = await getCtx();
  const id = Id.safeParse((await params).id);
  const body = z.object({ share: z.boolean() }).safeParse(await req.json().catch(() => null));
  if (!ctx || !id.success || !body.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  await setSharing(ctx.user.id, id.data, body.data.share);
  return NextResponse.json({ ok: true });
}
