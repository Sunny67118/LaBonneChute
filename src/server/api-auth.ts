import "server-only";
import { NextResponse } from "next/server";
import { getCtx, type Ctx, type Org } from "./auth";

/** Garde pour les routes API utilisées par l'interface (cookie de session). */
export async function requireApiOrg(opt: { sell?: boolean; buy?: boolean } = {}): Promise<(Ctx & { org: Org }) | NextResponse> {
  const ctx = await getCtx();
  if (!ctx?.org) return NextResponse.json({ error: "Non connecté" }, { status: 401 });
  if (ctx.org.status !== "active") return NextResponse.json({ error: "Organisation suspendue" }, { status: 403 });
  if (opt.sell && !ctx.org.can_sell) return NextResponse.json({ error: "Profil vendeur requis" }, { status: 403 });
  if (opt.buy && !ctx.org.can_buy) return NextResponse.json({ error: "Profil acheteur requis" }, { status: 403 });
  return ctx as Ctx & { org: Org };
}
