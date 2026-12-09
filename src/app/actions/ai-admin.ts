"use server";
import { requireAdmin } from "@/server/auth";
import { analyzeLotPhotos } from "@/server/ai";
import { processPhoto } from "@/server/images";
import { toMessage } from "@/server/action-utils";
import { rateLimit } from "@/server/rate-limit";

export interface AiTestState {
  ok: boolean;
  message?: string;
  provider?: string;
  model?: string | null;
  ms?: number;
  json?: string;
}

/** Bouton de test (admin) : une photo → chaîne d'images → analyse réelle, sans cache, comptée comme test. */
export async function aiTestAction(_prev: AiTestState, fd: FormData): Promise<AiTestState> {
  const ctx = await requireAdmin();
  if (!(await rateLimit(`ai-test:${ctx.user.id}`, 20, 3600))) return { ok: false, message: "Trop de tests cette heure-ci." };
  const file = fd.get("photo");
  if (!(file instanceof File) || file.size === 0) return { ok: false, message: "Choisissez une photo." };
  try {
    const p = await processPhoto(Buffer.from(await file.arrayBuffer()));
    const big = p.files.find((f) => f.suffix === "1600.webp")!;
    const started = Date.now();
    const r = await analyzeLotPhotos([{ hash: p.hash, data: big.buf }], String(fd.get("context") ?? "").slice(0, 300), { orgId: null, userId: ctx.user.id, test: true, useCache: false });
    return { ok: r.provider !== "manuel", message: r.notice ?? undefined, provider: r.provider, model: r.model, ms: Date.now() - started, json: JSON.stringify(r.analysis ?? r.prediction, null, 2) };
  } catch (e) {
    return { ok: false, message: toMessage(e) };
  }
}
