import { NextResponse, type NextRequest } from "next/server";

/**
 * Protection CSRF des routes API appelées par l'interface (cookie de session) :
 * les requêtes non-GET doivent venir de la même origine.
 * Exclues : API publique (clé Bearer), webhook Stripe (signature), cron (secret).
 */
export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  if (req.method !== "GET" && req.method !== "HEAD" && pathname.startsWith("/api/") && !pathname.startsWith("/api/v1/") && pathname !== "/api/stripe/webhook" && pathname !== "/api/cron") {
    const origin = req.headers.get("origin");
    const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
    if (!origin || new URL(origin).host !== host) return NextResponse.json({ error: "Origine refusée (CSRF)" }, { status: 403 });
  }
  return NextResponse.next();
}

export const config = { matcher: "/api/:path*" };
