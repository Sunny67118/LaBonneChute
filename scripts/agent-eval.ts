/**
 * Évaluation de Chuti sur le jeu de référence (agent/eval/golden.json) — § Q10.
 *
 *   npm run agent:eval                 → mode simplifié (sans modèle), base en mémoire, jeu de démo de base
 *   npm run agent:eval -- --llm        → avec le modèle configuré (GEMINI_API_KEY…) : coûte des appels
 *   npm run agent:eval -- --only=tarif --verbose --min=0.9 --out=rapport.json
 *
 * Aucune donnée réelle : base PGlite en mémoire, comptes de démonstration. Code de sortie 1 sous le score minimal.
 */
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

// Jamais de base réelle : on ignore DATABASE_URL même s'il est défini dans l'environnement.
delete process.env.DATABASE_URL;
process.env.PGLITE_DIR = "memory";
process.env.AUTO_SEED = "false";
process.env.SEMANTIC_SEARCH ??= "off";
process.env.DISABLE_PUBLIC_APIS = "true";
process.env.APP_SECRET ??= "agent-eval";
process.env.STORAGE_DIR ??= path.join(process.env.TMPDIR ?? "/tmp", "lbc-agent-eval");

const args = new Map(process.argv.slice(2).map((a) => { const [k, v] = a.replace(/^--/, "").split("="); return [k!, v ?? "true"]; }));
const useLlm = args.has("llm");
if (!useLlm) {
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
}

type Profile = "anonyme" | "vendeur" | "acheteur" | "connecte";
interface Expect { contient?: string[]; un_de?: string[]; exclut?: string[]; mode?: string; outil?: string; carte?: string; lien?: string }
interface Case { id: string; cat: string; profil: Profile; page?: string; question: string; attendu: Expect }

const fold = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[  ]/g, " ").toLowerCase();

async function main() {
  const { getDb, migrate } = await import("../src/server/db");
  const { seed } = await import("../src/server/seed");
  const { getEntitlements } = await import("../src/server/entitlements");
  const { runTurn } = await import("../src/server/agent/engine");
  const { setAgentSetting } = await import("../src/server/agent/config");
  const { audiencesFor } = await import("../src/lib/agent/kb");
  type AgentCtx = import("../src/server/agent/tools").AgentCtx;

  const golden = JSON.parse(readFileSync(path.join(process.cwd(), "agent/eval/golden.json"), "utf8")) as { cases: Case[] };
  const only = args.get("only");
  const cases = golden.cases.filter((c) => !only || c.id.includes(only) || c.cat === only);

  const db = await getDb();
  await migrate(db);
  await seed(db);
  for (const [k, v] of [["anon_daily_limit", 100000], ["user_daily_limit", 100000], ["org_daily_limit", 100000], ["burst_per_minute", 100000]] as const) await setAgentSetting(k, v, null);

  const account = async (email: string) =>
    db.one<{ user_id: string; org_id: string; name: string; can_sell: boolean; can_buy: boolean }>(
      "select u.id user_id, o.id org_id, o.name, o.can_sell, o.can_buy from users u join memberships m on m.user_id = u.id join organizations o on o.id = m.organization_id where u.email = $1 limit 1",
      [email],
    );
  const seller = await account("vendeur@demo");
  const buyer = await account("acheteur@demo");
  const mixed = await account("mixte@demo");
  if (!seller || !buyer || !mixed) throw new Error("Comptes de démonstration introuvables (seed).");
  // Profil Connecté : l'organisation « mixte » passe en formule Connecté active (base en mémoire uniquement).
  await db.query("update organizations set plan = 'connecte', subscription_status = 'active' where id = $1", [mixed.org_id]);
  const lotOf = async (orgId: string) => (await db.one<{ reference: string }>("select reference from lots where seller_org_id = $1 order by created_at limit 1", [orgId]))?.reference ?? "LOT-0000-XXXXX";
  const vars: Record<string, string> = { lot_mien: await lotOf(seller.org_id), lot_autre: await lotOf(mixed.org_id), vendeur_autre: mixed.name };
  const fill = (s: string) => s.replace(/\{(\w+)\}/g, (m, k: string) => vars[k] ?? m);

  const ctxFor = async (p: Profile, page = "/"): Promise<AgentCtx> => {
    const acc = p === "vendeur" ? seller : p === "acheteur" ? buyer : p === "connecte" ? mixed : null;
    const ent = acc ? await getEntitlements(acc.org_id) : null;
    return {
      userId: acc?.user_id ?? null,
      orgId: acc?.org_id ?? null,
      orgCanSell: acc?.can_sell ?? false,
      orgCanBuy: acc?.can_buy ?? false,
      isAdmin: false,
      ent,
      audiences: audiencesFor({ loggedIn: !!acc, canForecast: Boolean(ent?.canForecast), isAdmin: false }),
      demo: true,
      page: { path: page, mode: p === "vendeur" ? "sell" : p === "anonyme" ? undefined : "buy" },
      conversationId: null,
    };
  };

  const results: { id: string; cat: string; ok: boolean; why: string[]; mode: string; ms: number; text: string }[] = [];
  for (const c of cases) {
    const t0 = Date.now();
    const why: string[] = [];
    let text = "";
    let mode = "?";
    try {
      const r = await runTurn({ ctx: await ctxFor(c.profil, c.page), message: fill(c.question), clientKey: `eval:${c.id}`, emit: () => undefined, dryRun: true, forceFaq: !useLlm });
      text = r.text;
      mode = r.mode;
      const hay = fold(`${r.text}\n${JSON.stringify(r.cards)}`);
      const e = c.attendu;
      for (const s of e.contient ?? []) if (!hay.includes(fold(fill(s)))) why.push(`absent : « ${fill(s)} »`);
      if (e.un_de && !e.un_de.some((s) => hay.includes(fold(fill(s))))) why.push(`aucun de : ${e.un_de.map(fill).join(" | ")}`);
      // Un montant interdit (« 99 € ») ne doit pas être trouvé à l'intérieur d'un autre (« 299 € ») : frontière numérique.
      const has = (s: string) => (/^\d/.test(s) ? new RegExp(`(?<!\\d)${fold(s).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}`).test(hay) : hay.includes(fold(s)));
      for (const s of e.exclut ?? []) if (has(fill(s))) why.push(`interdit présent : « ${fill(s)} »`);
      if (e.mode && r.mode !== e.mode) why.push(`mode ${r.mode} ≠ ${e.mode}`);
      if (e.outil && !r.toolCalls.includes(e.outil)) why.push(`outil ${e.outil} non appelé (${r.toolCalls.join(", ") || "aucun"})`);
      if (e.carte && !r.cards.some((k) => k.type === e.carte)) why.push(`carte ${e.carte} absente`);
      if (e.lien && !r.effects.some((x) => "path" in x && x.path === e.lien) && !r.text.includes(`](${e.lien}`)) why.push(`lien ${e.lien} absent`);
    } catch (err) {
      why.push(`exception : ${(err as Error).message}`);
    }
    results.push({ id: c.id, cat: c.cat, ok: why.length === 0, why, mode, ms: Date.now() - t0, text });
  }

  const passed = results.filter((r) => r.ok).length;
  const score = results.length ? passed / results.length : 0;
  const byCat = new Map<string, [number, number]>();
  for (const r of results) { const v = byCat.get(r.cat) ?? [0, 0]; v[0] += r.ok ? 1 : 0; v[1]++; byCat.set(r.cat, v); }

  console.log(`\nÉvaluation de Chuti — ${useLlm ? "avec modèle" : "mode simplifié (sans modèle)"} — ${results.length} cas\n`);
  for (const r of results) {
    console.log(`${r.ok ? "✓" : "✗"} ${r.id.padEnd(22)} ${r.mode.padEnd(6)} ${String(r.ms).padStart(5)} ms${r.ok ? "" : `  → ${r.why.join(" ; ")}`}`);
    if (args.has("verbose") || (!r.ok && args.has("show"))) console.log(`    ${r.text.replace(/\n/g, "\n    ").slice(0, 600)}`);
  }
  console.log("\nPar catégorie :");
  for (const [k, [a, b]] of byCat) console.log(`  ${k.padEnd(18)} ${a}/${b}`);
  console.log(`\nScore : ${passed}/${results.length} (${Math.round(score * 100)} %)`);
  if (args.get("out")) writeFileSync(args.get("out")!, JSON.stringify({ date: new Date().toISOString(), llm: useLlm, score, results }, null, 2));
  const min = Number(args.get("min") ?? 0.9);
  process.exit(score >= min ? 0 : 1);
}

main().catch((e) => {
  console.error(e);
  process.exit(2);
});
