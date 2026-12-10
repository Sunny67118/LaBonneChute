import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { getCtx } from "@/server/auth";
import { rateLimit } from "@/server/rate-limit";
import { ActionRejected, confirmAction } from "@/server/agent/actions";

export const dynamic = "force-dynamic";

/**
 * POST /api/agent/actions/confirm — appelé UNIQUEMENT par le clic « Confirmer » / « Annuler » d'une carte d'action.
 * Revérifie jeton, expiration, usage unique, utilisateur, organisation active, droits et empreinte des paramètres.
 */
export async function POST(req: Request) {
  const ctx = await getCtx();
  if (!ctx) return NextResponse.json({ error: "Connexion requise" }, { status: 401 });
  if (!(await rateLimit(`agent:confirm:${ctx.user.id}`, 20, 60))) return NextResponse.json({ error: "Trop de demandes" }, { status: 429 });
  try {
    const r = await confirmAction({ userId: ctx.user.id, orgId: ctx.org?.id ?? null }, await req.json().catch(() => null));
    return NextResponse.json(r);
  } catch (e) {
    if (e instanceof ActionRejected) return NextResponse.json({ error: e.message, code: e.code }, { status: e.code === "forbidden" ? 403 : 409 });
    if (e instanceof ZodError) return NextResponse.json({ error: "Requête invalide", code: "invalid" }, { status: 400 });
    return NextResponse.json({ error: "L'action n'a pas pu être réalisée." }, { status: 500 });
  }
}
