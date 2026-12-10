import path from "node:path";
import type { NextConfig } from "next";

// En-têtes de sécurité appliqués à toutes les réponses.
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), geolocation=(self), microphone=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  // La Content-Security-Policy (à nonce) est posée par src/proxy.ts sur chaque page.
];

const nextConfig: NextConfig = {
  // Modèle de rendu dynamique classique (données toujours fraîches) — voir DECISIONS.md.
  cacheComponents: false,
  serverExternalPackages: ["@electric-sql/pglite", "pg", "sharp", "heic-convert", "@huggingface/transformers", "onnxruntime-node"],
  // Les migrations SQL sont lues à l'exécution (AUTO_MIGRATE) : on les embarque dans les fonctions serverless.
  // Fichiers lus à l'exécution. Le moteur du modèle de recherche (import dynamique, invisible au traçage
  // automatique) n'est embarqué QUE dans /api/search/embed : dans toutes les pages, il empêcherait Vercel de les
  // regrouper (12 fonctions au maximum sur l'offre Hobby).
  outputFileTracingIncludes: {
    "/**": ["./supabase/migrations/**", "./seed/photos/**"],
    "/api/search/embed": [
      "./node_modules/@huggingface/transformers/package.json",
      "./node_modules/@huggingface/transformers/dist/transformers.node.*",
      "./node_modules/@huggingface/jinja/**",
      "./node_modules/@huggingface/tokenizers/**",
      "./node_modules/onnxruntime-common/**",
      "./node_modules/onnxruntime-node/package.json",
      "./node_modules/onnxruntime-node/dist/**",
      "./node_modules/onnxruntime-node/lib/**",
      "./node_modules/onnxruntime-node/bin/napi-v6/linux/x64/**",
    ],
  },
  // Recherche intelligente : seul le moteur ONNX Linux x64 est utile sur Vercel (les autres plateformes pèsent ~250 Mo).
  outputFileTracingExcludes: {
    "/**": [
      "./node_modules/onnxruntime-node/bin/*/darwin/**",
      "./node_modules/onnxruntime-node/bin/*/win32/**",
      "./node_modules/onnxruntime-node/bin/*/linux/arm64/**",
      "./node_modules/onnxruntime-web/**",
      "./node_modules/@huggingface/transformers/dist/*.web*",
      "./.data/**",
    ],
  },
  experimental: { serverActions: { bodySizeLimit: "4mb" } },
  turbopack: {
    // Worktree Git qui partage le node_modules d'une autre copie (lien symbolique) : TURBOPACK_ROOT=.. en local.
    ...(process.env.TURBOPACK_ROOT ? { root: path.resolve(process.env.TURBOPACK_ROOT) } : {}),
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
