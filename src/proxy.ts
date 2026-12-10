import { NextResponse, type NextRequest } from "next/server";

/**
 * 1. Pages : Content-Security-Policy à nonce (un nonce aléatoire par requête, pas de 'unsafe-inline' pour les scripts)
 *    + Cache-Control privé sur les espaces connectés.
 * 2. API appelées par l'interface (cookie de session) : protection CSRF — les requêtes non-GET doivent venir
 *    de la même origine. Exclues : API publique (clé Bearer), webhook Stripe (signature), cron (secret),
 *    calcul des vecteurs de recherche (appel interne signé).
 */
export function buildCsp(nonce: string, dev = process.env.NODE_ENV === "development") {
  return [
    "default-src 'self'",
    `script-src 'self' 'nonce-${nonce}' 'strict-dynamic'${dev ? " 'unsafe-eval'" : ""}`,
    // Styles : les attributs style="" (barres, jauges, positions) ne peuvent pas porter de nonce — voir DECISIONS.md.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
    "connect-src 'self'",
    "frame-src 'self' https://checkout.stripe.com",
    "font-src 'self' data:",
    "worker-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self' https://checkout.stripe.com https://billing.stripe.com https://connect.stripe.com",
    "frame-ancestors 'none'",
    ...(dev ? [] : ["upgrade-insecure-requests"]),
  ].join("; ");
}

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;

  if (pathname.startsWith("/api/")) {
    if (req.method !== "GET" && req.method !== "HEAD" && !pathname.startsWith("/api/v1/") && pathname !== "/api/stripe/webhook" && pathname !== "/api/cron" && pathname !== "/api/search/embed") {
      const origin = req.headers.get("origin");
      const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
      if (!origin || new URL(origin).host !== host) return NextResponse.json({ error: "Origine refusée (CSRF)" }, { status: 403 });
    }
    return NextResponse.next();
  }

  const nonce = Buffer.from(crypto.randomUUID()).toString("base64");
  const csp = buildCsp(nonce);
  const headers = new Headers(req.headers);
  headers.set("x-nonce", nonce);
  headers.set("Content-Security-Policy", csp);
  const res = NextResponse.next({ request: { headers } });
  res.headers.set("Content-Security-Policy", csp);
  if (pathname.startsWith("/app") || pathname.startsWith("/admin") || pathname.startsWith("/onboarding") || pathname.startsWith("/compte") || pathname.startsWith("/reauth")) res.headers.set("Cache-Control", "private, no-store");
  return res;
}

export const config = {
  matcher: [
    "/api/:path*",
    {
      source: "/((?!api|_next/static|_next/image|favicon.ico|icon.svg|sw.js|manifest.webmanifest|brand/|seed/|.*\\.(?:png|jpg|jpeg|webp|avif|svg|ico|txt)$).*)",
      missing: [
        { type: "header", key: "next-router-prefetch" },
        { type: "header", key: "purpose", value: "prefetch" },
      ],
    },
  ],
};
