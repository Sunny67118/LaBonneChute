import { NextResponse } from "next/server";
import { getCtx } from "@/server/auth";
import { getEntitlements } from "@/server/entitlements";
import { agentAvailable, type ContextKey } from "@/server/agent/config";
import { llmProvider } from "@/server/agent/llm";
import { userTipsEnabled } from "@/server/agent/session";

export const dynamic = "force-dynamic";

/** Configuration publique (non sensible) du widget : nom, accueil, suggestions par contexte, options. */
export async function GET(req: Request) {
  const { enabled, killed, settings } = await agentAvailable();
  const ctx = await getCtx();
  const path = new URL(req.url).searchParams.get("path") ?? "/";
  const mode = new URL(req.url).searchParams.get("mode");
  const canForecast = ctx?.org ? (await getEntitlements(ctx.org)).canForecast : false;
  let key: ContextKey = "public";
  if (path.startsWith("/admin")) key = "admin";
  else if (ctx && path.startsWith("/app/acheter/approvisionnement")) key = canForecast ? "forecast" : "forecast_locked";
  else if (ctx && (mode === "sell" || path.startsWith("/app/vendre"))) key = "sell";
  else if (ctx && (mode === "buy" || path.startsWith("/app/acheter"))) key = "buy";
  const p = llmProvider();
  return NextResponse.json(
    {
      enabled,
      simplified: killed || !p.configured,
      name: settings.name,
      welcome: settings.welcome,
      bubble: settings.first_visit_bubble,
      suggestions: settings.suggestions[key] ?? settings.suggestions.public,
      loggedIn: !!ctx,
      tips: settings.proactive_tips && (await userTipsEnabled(ctx?.user.id ?? null)),
      voice: settings.voice_input,
      photo: settings.photo_input,
      retentionDays: settings.retention_days,
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
