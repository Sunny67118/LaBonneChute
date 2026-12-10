import { NextResponse } from "next/server";
import { getCtx } from "@/server/auth";
import { deleteConversation, listConversations } from "@/server/agent/store";

export const dynamic = "force-dynamic";

/** GET : mes conversations. DELETE : tout mon historique (droit à l'effacement). */
export async function GET() {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ conversations: [] });
  return NextResponse.json({ conversations: await listConversations(ctx.user.id) }, { headers: { "Cache-Control": "no-store" } });
}

export async function DELETE() {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  return NextResponse.json({ deleted: await deleteConversation(ctx.user.id, "all") });
}
