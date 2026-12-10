import { NextResponse, type NextRequest } from "next/server";
import { openapiSpec } from "@/lib/openapi";
import { loadSpecRefs } from "@/server/specs";

/** Documentation lisible générée depuis la spécification OpenAPI (sans script externe). */
export async function GET(req: NextRequest) {
  const base = process.env.NEXT_PUBLIC_APP_URL ?? req.nextUrl.origin;
  const spec = openapiSpec(base, (await loadSpecRefs()).defs);
  const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;" })[c]!);
  const paths = Object.entries(spec.paths)
    .flatMap(([p, ops]) => Object.entries(ops as Record<string, { summary: string }>).map(([m, op]) => `<div class="op"><span class="m ${m}">${m.toUpperCase()}</span> <code>/api/v1${p}</code> — ${esc(op.summary)}</div>`))
    .join("");
  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>API La Bonne Chute</title>
<style>body{font-family:system-ui,sans-serif;max-width:860px;margin:2rem auto;padding:0 1rem;color:#1c2024;line-height:1.5}code,pre{background:#f1f3f5;border-radius:6px;padding:2px 6px}pre{padding:12px;overflow:auto}.op{padding:8px;border:1px solid #dde1e5;border-radius:8px;margin:6px 0}.m{font-weight:bold;padding:2px 8px;border-radius:4px;color:#fff}.get{background:#1f8a4c}.post{background:#d9480f}h1{color:#24292f}</style></head><body>
<h1>API La Bonne Chute <small>v${spec.info.version}</small></h1>
<p>${esc(spec.info.description).replace(/\n/g, "<br>")}</p>
<p>Spécification complète : <a href="/api/openapi.json">/api/openapi.json</a> (importable dans Swagger Editor, Postman, Insomnia).</p>
<h2>Points d'accès</h2>${paths}
<h2>Exemples</h2>
<pre>curl -X POST ${base}/api/v1/lots \\
  -H "Authorization: Bearer lbc_live_xxx" -H "Content-Type: application/json" \\
  -d '{"material":"acier","form":"profilé","grade":"S235","estimated_weight_kg":1200,"price_per_t_eur":420,"external_ref":"ART-4521","photo_urls":["https://exemple.fr/photos/benne-12.jpg"]}'</pre>
<pre>curl -X POST "${base}/api/v1/lots/batch?mode=valid_only" \\
  -H "Authorization: Bearer lbc_live_xxx" -H "Content-Type: text/csv" \\
  --data-binary @chutes-semaine.csv</pre>
<h2>Vérifier un webhook (Node.js)</h2>
<pre>const [t, v1] = header.split(",").map(p => p.split("=")[1]);
const expected = crypto.createHmac("sha256", secret).update(t + "." + rawBody).digest("hex");
const ok = crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(v1)) && Date.now()/1000 - Number(t) &lt; 300;</pre>
<p>Collection de requêtes d'exemple : <code>docs/api-examples.http</code> dans le dépôt.</p>
</body></html>`;
  return new NextResponse(html, { headers: { "Content-Type": "text/html; charset=utf-8" } });
}
