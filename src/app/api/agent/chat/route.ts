import { NextResponse } from "next/server";
import { z } from "zod";
import { runTurn } from "@/server/agent/engine";
import { buildAgentCtx, clientKey, PageContextSchema } from "@/server/agent/session";
import { log } from "@/server/log";
import type { AgentEvent } from "@/server/agent/types";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const BodySchema = z.object({
  message: z.string().trim().min(1).max(4000),
  conversationId: z.uuid().nullable().optional(),
  page: PageContextSchema,
  /** Visiteurs anonymes : historique de la session du navigateur (rien n'est enregistré côté serveur). */
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(2000) })).max(12).optional(),
});

/** POST /api/agent/chat — réponse en flux (Server-Sent Events). Le navigateur ne parle qu'à cette API. */
export async function POST(req: Request) {
  const parsed = BodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Requête invalide" }, { status: 400 });
  const body = parsed.data;
  const ctx = await buildAgentCtx(body.page, body.conversationId ?? null);
  const key = clientKey(req);
  const enc = new TextEncoder();
  const stream = new ReadableStream({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(enc.encode(`data: ${JSON.stringify(e)}\n\n`));
        } catch {
          /* flux fermé par le navigateur (bouton Arrêter) */
        }
      };
      try {
        await runTurn({ ctx, message: body.message, clientHistory: ctx.userId ? undefined : body.history, clientKey: key, emit, signal: req.signal });
      } catch (e) {
        log.error("agent.turn_failed", { error: e instanceof Error ? e.name : "unknown" });
        emit({ type: "state", state: "offline" });
        emit({ type: "error", message: "Je n'ai pas pu répondre pour le moment. L'aide du site reste disponible." });
        emit({ type: "done", messageId: null });
      } finally {
        try {
          controller.close();
        } catch {
          /* déjà fermé */
        }
      }
    },
  });
  return new Response(stream, { headers: { "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store, no-transform", "X-Accel-Buffering": "no" } });
}
