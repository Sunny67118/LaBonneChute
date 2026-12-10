import Link from "next/link";
import { requireAdmin } from "@/server/auth";
import { Alert, Badge, Button, Card, Field, Flash, Input, PageHeader, Stat, Table, Textarea } from "@/components/ui";
import { dateFr } from "@/lib/format";
import { agentEnv, getAgentSettings, PROMPT_VERSION, type ContextKey } from "@/server/agent/config";
import { llmProvider } from "@/server/agent/llm";
import { kbIndexStatus } from "@/server/agent/retrieval";
import { adminReadConversation, agentStats, kbOverview, reviewableConversations } from "@/server/agent/admin";
import { rebuildKbIndex, saveAgentSettings, toggleAgent } from "@/app/actions/agent-admin";
import { ChutiAvatar } from "@/components/chuti/chuti-avatar";
import { AgentConsole } from "./console";

export const metadata = { title: "Agent IA (Chuti)" };

const CONTEXTS: [ContextKey, string][] = [
  ["public", "Pages publiques"], ["sell", "Espace vendeur"], ["buy", "Espace acheteur"],
  ["forecast", "Prévisions (Connecté)"], ["forecast_locked", "Prévisions verrouillées"], ["admin", "Admin"],
];

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const admin = await requireAdmin();
  const [settings, stats, kbIdx, convs] = await Promise.all([getAgentSettings(), agentStats(30), kbIndexStatus(), reviewableConversations()]);
  const env = agentEnv();
  const llm = llmProvider();
  const kb = kbOverview();
  const conv = sp.conv && /^[0-9a-f-]{36}$/i.test(sp.conv) ? await adminReadConversation(admin.user.id, sp.conv) : null;
  const s = stats.sum;
  const total = s?.msgs ?? 0;
  const pct = (a: number, b: number) => (b > 0 ? `${Math.round((a / b) * 100)} %` : "—");
  const fbTotal = (stats.feedback?.up ?? 0) + (stats.feedback?.down ?? 0);

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title="Agent IA — Chuti" subtitle="Réglages, statistiques (30 jours), console de test, base de connaissances et conversations signalées." eyebrow={<ChutiAvatar size={28} decorative />} />
      <Flash sp={sp} />

      {!env.featureOn ? (
        <Alert>FEATURE_AGENT=off : l&apos;assistant est masqué partout, quel que soit le réglage ci-dessous.</Alert>
      ) : llm.configured ? (
        <Alert tone="info">Fournisseur : <strong>{llm.provider}</strong> ({llm.model}). Budget quotidien : {env.dailyBudgetUsd > 0 ? `${env.dailyBudgetUsd} $` : "illimité"}. Prompt système v{PROMPT_VERSION}.</Alert>
      ) : (
        <Alert>Aucun modèle configuré (GEMINI_API_KEY absente ou AGENT_PROVIDER=none) : Chuti répond en mode simplifié, à partir de la base de connaissances et des outils.</Alert>
      )}

      <Card className="flex flex-wrap items-center gap-3">
        <p className="mr-auto text-sm">
          Assistant : <Badge tone={settings.enabled ? "green" : "neutral"}>{settings.enabled ? "activé" : "désactivé"}</Badge>{" "}
          Coupe-circuit : <Badge tone={settings.kill_switch ? "warning" : "neutral"}>{settings.kill_switch ? "actif (mode simplifié forcé)" : "inactif"}</Badge>
        </p>
        <form action={toggleAgent}>
          <input type="hidden" name="which" value="enabled" /><input type="hidden" name="value" value={String(!settings.enabled)} />
          <Button variant="secondary">{settings.enabled ? "Désactiver Chuti" : "Activer Chuti"}</Button>
        </form>
        <form action={toggleAgent}>
          <input type="hidden" name="which" value="kill_switch" /><input type="hidden" name="value" value={String(!settings.kill_switch)} />
          <Button variant="secondary">{settings.kill_switch ? "Lever le coupe-circuit" : "Couper le modèle (coupe-circuit)"}</Button>
        </form>
      </Card>

      <div className="grid gap-3 sm:grid-cols-4">
        <Card><Stat label="Messages" value={total} hint={`${stats.byDay.reduce((a, r) => a + r.conv, 0)} interlocuteur(s)·jour sur 14 j`} /></Card>
        <Card><Stat label="Taux de résolution" value={pct(s?.answered ?? 0, total)} hint={`${s?.unanswered ?? 0} sans réponse`} /></Card>
        <Card><Stat label="Avis positifs" value={pct(stats.feedback?.up ?? 0, fbTotal)} hint={`${fbTotal} avis`} /></Card>
        <Card><Stat label="Coût estimé" value={`${Number(s?.cost ?? 0).toFixed(2)} $`} hint={`${Number(s?.tin ?? 0).toLocaleString("fr-FR")} jetons entrée · ${Number(s?.tout ?? 0).toLocaleString("fr-FR")} sortie`} /></Card>
        <Card><Stat label="Temps moyen" value={s?.avg_ms ? `${(s.avg_ms / 1000).toFixed(1)} s` : "—"} /></Card>
        <Card><Stat label="Mode simplifié" value={pct(s?.faq ?? 0, total)} hint={`modèle ${pct(s?.llm ?? 0, total)} · refus ${pct(s?.guard ?? 0, total)}`} /></Card>
        <Card><Stat label="Erreurs / limites" value={`${s?.errors ?? 0} / ${s?.limits ?? 0}`} hint="erreurs fournisseur · plafonds atteints" /></Card>
        <Card><Stat label="Actions" value={`${s?.executed ?? 0} / ${s?.actions ?? 0}`} hint="confirmées / proposées" /></Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Questions sans réponse</h2>
          <Table head={["Extrait (masqué)", "Nombre", "Dernière"]} rows={stats.unanswered.map((u) => [u.excerpt ?? "—", u.n, dateFr(u.last, true)])} empty="Aucune question sans réponse." />
          <p className="text-xs text-text-3">À traiter en complétant un article de /knowledge puis `npm run kb:build`.</p>
        </Card>
        <Card className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Sujets fréquents</h2>
          <Table head={["Article", "Questions"]} rows={stats.topics.map((t) => [t.topic, t.n])} empty="Pas encore de données." />
          <h3 className="text-sm font-semibold">Par jour (14 jours)</h3>
          <Table head={["Jour", "Messages", "Interlocuteurs"]} rows={stats.byDay.map((r) => [r.d, r.n, r.conv])} empty="Aucun message." />
        </Card>
      </div>

      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Console de test</h2>
        <AgentConsole />
      </Card>

      <Card className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <h2 className="mr-auto font-display text-lg font-semibold">Base de connaissances</h2>
          <form action={rebuildKbIndex}><Button variant="secondary">Reconstruire l&apos;index</Button></form>
        </div>
        <p className="text-sm text-text-2">
          {kb.articles.length} articles · {kbIdx.chunks} passages ({kbIdx.indexed} indexés, {kbIdx.withVectors} avec vecteur{kbIdx.model ? ` ${kbIdx.model}` : ""}) ·{" "}
          {kb.toValidate} article(s) « à valider » · mise à jour de l&apos;index : {kbIdx.updatedAt ? dateFr(kbIdx.updatedAt, true) : "jamais"}.
          Les articles se modifient dans le dépôt (/knowledge), relus puis générés par `npm run kb:build`.
        </p>
        {kb.pagesWithoutArticle.length > 0 && <Alert tone="info">Pages sans article dédié : {kb.pagesWithoutArticle.join(", ")}</Alert>}
        <Table
          head={["Article", "Public", "Mise à jour", "État"]}
          rows={kb.articles.map((a) => [a.titre, a.public, a.mise_a_jour, a.generated ? <Badge key="g">généré</Badge> : a.a_valider ? <Badge key="v" tone="warning">à valider</Badge> : <Badge key="ok" tone="green">validé</Badge>])}
        />
      </Card>

      <Card className="flex flex-col gap-3">
        <h2 className="font-display text-lg font-semibold">Conversations signalées ou partagées</h2>
        <p className="text-xs text-text-3">Seules les conversations signalées (avis négatif commenté) ou partagées par l&apos;utilisateur sont visibles. Contenu anonymisé ; chaque consultation est journalisée.</p>
        <Table
          head={["Mise à jour", "Messages", "Motif", ""]}
          rows={convs.map((c) => [dateFr(c.updated_at, true), c.n, [c.flagged && "signalée", c.share_allowed && "partagée"].filter(Boolean).join(", "), <Link key={c.id} href={`/admin/agent?conv=${c.id}`} className="underline">Consulter</Link>])}
          empty="Aucune conversation signalée ou partagée."
        />
        {conv && (
          <div className="flex flex-col gap-2 rounded-lg border border-line bg-bg-1 p-3 text-sm">
            {conv.messages.map((m, i) => (
              <div key={i} className={m.role === "user" ? "self-end max-w-[80%] rounded-lg bg-bg-2 p-2" : "max-w-[80%] p-2"}>
                <p className="text-xs text-text-3">{m.role === "user" ? "Utilisateur" : `Chuti (${m.mode})`} · {dateFr(m.created_at, true)}{m.feedback ? ` · avis ${m.feedback > 0 ? "👍" : "👎"}` : ""}</p>
                <p className="whitespace-pre-wrap">{m.content}</p>
                {m.comment && <p className="text-xs text-text-2">Commentaire : {m.comment}</p>}
              </div>
            ))}
          </div>
        )}
      </Card>

      <Card>
        <form action={saveAgentSettings} className="flex flex-col gap-3">
          <h2 className="font-display text-lg font-semibold">Réglages</h2>
          <div className="grid gap-3 sm:grid-cols-3">
            <Field label="Nom affiché" htmlFor="ag-name"><Input id="ag-name" name="name" defaultValue={settings.name} maxLength={30} /></Field>
            <Field label="Bulle de première visite" htmlFor="ag-bubble"><Input id="ag-bubble" name="first_visit_bubble" defaultValue={settings.first_visit_bubble} maxLength={80} /></Field>
            <Field label="Rétention (jours)" htmlFor="ag-ret"><Input id="ag-ret" name="retention_days" type="number" min={1} max={730} defaultValue={settings.retention_days} /></Field>
          </div>
          <Field label="Message d'accueil" htmlFor="ag-welcome"><Textarea id="ag-welcome" name="welcome" defaultValue={settings.welcome} maxLength={300} className="min-h-16" /></Field>
          <div className="grid gap-3 sm:grid-cols-4">
            <Field label="Messages / utilisateur / jour" htmlFor="ag-u"><Input id="ag-u" name="user_daily_limit" type="number" defaultValue={settings.user_daily_limit} /></Field>
            <Field label="Messages / organisation / jour" htmlFor="ag-o"><Input id="ag-o" name="org_daily_limit" type="number" defaultValue={settings.org_daily_limit} /></Field>
            <Field label="Messages / visiteur / jour" htmlFor="ag-a"><Input id="ag-a" name="anon_daily_limit" type="number" defaultValue={settings.anon_daily_limit} /></Field>
            <Field label="Rafale (par minute)" htmlFor="ag-b"><Input id="ag-b" name="burst_per_minute" type="number" defaultValue={settings.burst_per_minute} /></Field>
            <Field label="Longueur max. d'un message" htmlFor="ag-m"><Input id="ag-m" name="max_message_chars" type="number" defaultValue={settings.max_message_chars} /></Field>
            <Field label="Historique envoyé au modèle" htmlFor="ag-h"><Input id="ag-h" name="max_history_messages" type="number" defaultValue={settings.max_history_messages} /></Field>
            <Field label="Erreurs avant coupe-circuit (10 min)" htmlFor="ag-e"><Input id="ag-e" name="breaker_errors" type="number" defaultValue={settings.breaker_errors} /></Field>
          </div>
          <div className="flex flex-wrap gap-4 text-sm">
            <label className="flex items-center gap-2"><input type="checkbox" name="proactive_tips" defaultChecked={settings.proactive_tips} /> Suggestions proactives</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="voice_input" defaultChecked={settings.voice_input} /> Dictée vocale</label>
            <label className="flex items-center gap-2"><input type="checkbox" name="photo_input" defaultChecked={settings.photo_input} /> Envoi de photo (non réalisé)</label>
          </div>
          <h3 className="text-sm font-semibold">Suggestions par contexte (une par ligne, 6 max.)</h3>
          <div className="grid gap-3 sm:grid-cols-3">
            {CONTEXTS.map(([k, l]) => (
              <Field key={k} label={l} htmlFor={`sugg-${k}`}><Textarea id={`sugg-${k}`} name={`sugg_${k}`} defaultValue={(settings.suggestions[k] ?? []).join("\n")} /></Field>
            ))}
          </div>
          <Button className="self-start">Enregistrer les réglages</Button>
        </form>
      </Card>
    </div>
  );
}
