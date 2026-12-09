import { getDb } from "@/server/db";
import { aiLimits, aiStatus } from "@/server/ai";
import { Alert, Card, PageHeader, Stat, Table } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { AiTestForm } from "./test-form";

export const metadata = { title: "IA — analyse des photos" };

const STATUS_LABEL: Record<string, string> = {
  ok: "Réussi", cache: "Cache", error: "Erreur", timeout: "Délai dépassé", quota: "Quota fournisseur", invalid_key: "Clé invalide",
  invalid_output: "Réponse invalide", limit: "Limite atteinte", disabled: "Désactivée",
};

export default async function Page() {
  const db = await getDb();
  const st = aiStatus();
  const lim = aiLimits();
  const [sum, byDay, recent, acc] = await Promise.all([
    db.one<{ calls: number; ok: number; cache: number; failed: number; cost: string | null; tin: string | null; tout: string | null; avg_ms: number | null }>(
      `select count(*) filter (where status <> 'cache')::int as calls, count(*) filter (where status = 'ok')::int as ok, count(*) filter (where status = 'cache')::int as cache,
              count(*) filter (where status in ('error','timeout','quota','invalid_key','invalid_output'))::int as failed,
              sum(cost_usd) as cost, sum(input_tokens) as tin, sum(output_tokens) as tout, round(avg(latency_ms) filter (where status = 'ok'))::int as avg_ms
       from ai_calls where created_at > now() - interval '30 days'`,
    ),
    db.query<{ d: string; n: number; failed: number; cost: string | null }>(
      `select to_char(date_trunc('day', created_at), 'YYYY-MM-DD') as d, count(*) filter (where status <> 'cache')::int as n,
              count(*) filter (where status in ('error','timeout','quota','invalid_key','invalid_output'))::int as failed, sum(cost_usd) as cost
       from ai_calls where created_at > now() - interval '14 days' group by 1 order by 1 desc`,
    ),
    db.query<{ created_at: string; provider: string; model: string | null; status: string; latency_ms: number | null; photos: number; cost_usd: string | null; error_code: string | null; org: string | null; is_test: boolean }>(
      `select c.created_at, c.provider, c.model, c.status, c.latency_ms, c.photos, c.cost_usd, c.error_code, o.name as org, c.is_test
       from ai_calls c left join organizations o on o.id = c.organization_id order by c.created_at desc limit 50`,
    ),
    // Précision mesurée : prédiction IA vs valeurs finales validées par l'atelier (avec consentement).
    db.one<{ n: number; mat: number; in_range: number; mape: number | null }>(
      `select count(*)::int as n,
              count(*) filter (where output->>'matiere' = corrected->>'material')::int as mat,
              count(*) filter (where (corrected->>'weight_kg')::numeric between (output->'poids_estime_kg'->>'min')::numeric and (output->'poids_estime_kg'->>'max')::numeric)::int as in_range,
              avg(abs((output->'poids_estime_kg'->>'valeur')::numeric - (corrected->>'weight_kg')::numeric) / nullif((corrected->>'weight_kg')::numeric, 0)) filter (where output->'poids_estime_kg'->>'valeur' is not null)::float8 as mape
       from ai_predictions where corrected is not null and created_at > now() - interval '90 days'`,
    ),
  ]);
  const errorRate = sum && sum.calls > 0 ? Math.round((sum.failed / sum.calls) * 100) : 0;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : "—");
  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="IA — analyse des photos" subtitle="Fournisseur, coûts estimés, erreurs et précision mesurée (30 derniers jours)." />
      {st.active ? (
        <Alert tone="info">
          Fournisseur actif : <strong>{st.active}</strong> ({st.model}). Ordre de repli : {st.order.join(" → ")} → saisie manuelle. Réglage AI_PROVIDER = {st.setting}.
        </Alert>
      ) : (
        <Alert>Aucun fournisseur configuré (ou AI_PROVIDER=none) : les vendeurs remplissent le formulaire à la main. Renseignez GEMINI_API_KEY dans les variables d&apos;environnement du serveur.</Alert>
      )}
      <div className="grid gap-3 sm:grid-cols-4">
        <Card><Stat label="Appels (hors cache)" value={sum?.calls ?? 0} hint={`${sum?.cache ?? 0} servis par le cache`} /></Card>
        <Card><Stat label="Taux d'erreur" value={`${errorRate} %`} hint={`${sum?.failed ?? 0} échec(s)`} /></Card>
        <Card><Stat label="Coût estimé" value={`${Number(sum?.cost ?? 0).toFixed(2)} $`} hint={`${Number(sum?.tin ?? 0).toLocaleString("fr-FR")} jetons entrée · ${Number(sum?.tout ?? 0).toLocaleString("fr-FR")} sortie`} /></Card>
        <Card><Stat label="Temps moyen" value={sum?.avg_ms ? `${(sum.avg_ms / 1000).toFixed(1)} s` : "—"} hint="analyses réussies" /></Card>
      </div>
      <Card className="flex flex-col gap-2">
        <h2 className="font-display text-lg font-semibold">Précision mesurée (90 jours)</h2>
        {acc && acc.n > 0 ? (
          <p className="text-sm text-text-2">
            Sur {acc.n} lot(s) corrigé(s) par les ateliers : matière correcte {pct(acc.mat, acc.n)} ; poids final dans la fourchette proposée {pct(acc.in_range, acc.n)} ;
            écart moyen sur le poids {acc.mape != null ? `${Math.round(acc.mape * 100)} %` : "—"}.
          </p>
        ) : (
          <p className="text-sm text-text-2">Pas encore de lot publié après analyse avec consentement à l&apos;amélioration.</p>
        )}
        <p className="text-xs text-text-3">Limites : {lim.orgDay}/jour et {lim.orgMonth}/mois par organisation ; {lim.globalDay}/jour et {lim.globalMonth}/mois au total (0 = illimité). Coût = estimation selon AI_COST_*_PER_MTOK ; la facture du fournisseur fait foi.</p>
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Tester avec une photo</h2>
        <AiTestForm />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Par jour (14 jours)</h2>
        <Table head={["Jour", "Appels", "Échecs", "Coût estimé"]} rows={byDay.map((r) => [r.d, r.n, r.failed, `${Number(r.cost ?? 0).toFixed(3)} $`])} empty="Aucun appel." />
      </Card>
      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Journal (50 derniers)</h2>
        <Table
          head={["Date", "Organisation", "Fournisseur", "Statut", "Photos", "Durée", "Coût"]}
          rows={recent.map((r) => [
            dateFr(r.created_at, true),
            r.is_test ? "Test admin" : (r.org ?? "—"),
            `${r.provider}${r.model ? ` · ${r.model}` : ""}`,
            `${STATUS_LABEL[r.status] ?? r.status}${r.error_code && r.status !== "ok" ? ` (${r.error_code})` : ""}`,
            r.photos,
            r.latency_ms != null ? `${(r.latency_ms / 1000).toFixed(1)} s` : "—",
            r.cost_usd != null ? `${Number(r.cost_usd).toFixed(4)} $` : "—",
          ])}
          empty="Aucun appel."
        />
      </Card>
    </div>
  );
}
