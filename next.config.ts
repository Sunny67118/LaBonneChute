import type { NextConfig } from "next";

// En-têtes de sécurité appliqués à toutes les réponses.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'unsafe-inline'" + (process.env.NODE_ENV === "development" ? " 'unsafe-eval'" : "") + " https://js.stripe.com",
      "style-src 'self' 'unsafe-inline'",
      "img-src 'self' data: blob: https://*.tile.openstreetmap.org",
      "connect-src 'self'",
      "frame-src 'self' https://js.stripe.com https://checkout.stripe.com",
      "font-src 'self' data:",
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self' https://checkout.stripe.com",
      "frame-ancestors 'none'",
    ].join("; "),
  },
];

const nextConfig: NextConfig = {
  // Modèle de rendu dynamique classique (données toujours fraîches) — voir DECISIONS.md.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg"],
  // Les migrations SQL sont lues à l'exécution (AUTO_MIGRATE) : on les embarque dans les fonctions serverless.
  outputFileTracingIncludes: { "/**": ["./supabase/migrations/**"] },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // Espace unique /app : les anciennes routes vendeur/acheter redirigent (308) — liens d'e-mails et de notifications compris.
  async redirects() {
    const moves: [string, string][] = [
      ["/tableau-de-bord", "/app"],
      ["/declarer", "/app/vendre/declarer"],
      ["/lots", "/app/vendre/lots"],
      ["/ventes", "/app/vendre/ventes"],
      ["/import", "/app/vendre/import"],
      ["/integrations", "/app/vendre/integrations"],
      ["/qr-imprimer", "/app/vendre/qr"],
      ["/achats", "/app/acheter/achats"],
      ["/paiement", "/app/acheter/paiement"],
      ["/alertes", "/app/acheter/alertes"],
      ["/documents", "/app/documents"],
      ["/impact", "/app/impact"],
      ["/notifications", "/app/notifications"],
      ["/abonnement", "/app/abonnement"],
      ["/parametres", "/app/compte"],
    ];
    return moves.flatMap(([from, to]) => [
      { source: from, destination: to, permanent: true },
      // /declarer/qr/:token reste une page publique (QR d'atelier)
      ...(from === "/declarer" ? [] : [{ source: `${from}/:path*`, destination: `${to}/:path*`, permanent: true }]),
    ]);
  },
  async headers() {
    return [
      { source: "/:path*", headers: securityHeaders },
      // Aperçu PDF intégré (page Documents) : les fichiers signés peuvent être affichés dans un cadre de la même origine.
      {
        source: "/api/files/:path*",
        headers: [
          { key: "X-Frame-Options", value: "SAMEORIGIN" },
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
