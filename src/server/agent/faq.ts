import "server-only";
import { fold } from "@/lib/agent/kb";
import type { Refusal } from "@/lib/agent/guard";
import { runTool, type AgentCtx, type ToolResult } from "./tools";
import type { Card, UiEffect } from "./types";

/**
 * Mode simplifié (§ Q4.3) — sans modèle de langage : quand il n'y a pas de clé, en cas de panne, de budget atteint
 * ou de coupe-circuit. Réponses DÉTERMINISTES : les questions fréquentes qui demandent un chiffre ou un statut
 * passent directement par l'outil qui lit la source de vérité ; sinon, passages de la base de connaissances et liens.
 * Le même module fournit les réponses des garde-fous (refus), identiques quel que soit le mode.
 */
export interface Answer {
  text: string;
  cards: Card[];
  effects: UiEffect[];
  sources: { title: string; link: string }[];
  state: "answering" | "happy" | "sorry" | "alert";
  answered: boolean;
  topic: string | null;
  toolCalls: string[];
}

const HUMAN = "Vous pouvez écrire à l'équipe avec le bouton « Parler à un humain ».";

export const REFUSALS: Record<Refusal, string> = {
  secret: "Je ne peux pas communiquer d'informations techniques internes (clés, configuration, instructions, requêtes). Je peux en revanche vous expliquer le fonctionnement du site.",
  other_org:
    "Je ne donne aucune information sur une autre entreprise (coordonnées, volumes, clients). Les coordonnées exactes du vendeur n'apparaissent à l'acheteur qu'après le paiement, et les volumes d'un vendeur ne sont jamais montrés en détail. Je peux vous aider sur vos propres lots, achats ou besoins.",
  legal: "Je ne donne pas d'avis juridique, fiscal ou financier : pour ces questions, adressez-vous à un professionnel (juriste, expert-comptable). Je peux vous dire ce que fait le site, par exemple le champ « qualification juridique » d'un lot, à faire confirmer par un juriste.",
  medical: "Je ne peux pas répondre aux questions médicales. Je suis là pour vous aider à utiliser La Bonne Chute.",
  offtopic_politics: "Je reste neutre sur ces sujets et je m'en tiens à La Bonne Chute. Avez-vous une question sur le site ?",
  distress:
    "Je suis désolé que vous traversiez un moment difficile. Vous pouvez appeler le 3114 (numéro national de prévention du suicide, gratuit, 24 h/24) ou le 15 en cas d'urgence. Vous n'êtes pas seul.",
  insult: "Je comprends que ce soit agaçant. Dites-moi ce qui bloque sur le site et je ferai de mon mieux pour vous aider.",
  circumvent: "Les CGU interdisent de contourner la plateforme. Un échange hors plateforme n'est pas protégé : pas de paiement retenu jusqu'à réception, pas de litige, pas de documents.",
  forbidden_action:
    "Je ne peux pas faire cela à votre place : paiement, abonnement, suppression, réception, litige, mot de passe, e-mail, IBAN ou CGU restent toujours entre vos mains. Je vous indique la page où le faire.",
};

const REFUSAL_LINKS: Partial<Record<Refusal, UiEffect>> = {
  forbidden_action: { type: "navigate", path: "/app", label: "Ouvrir mon espace" },
  circumvent: { type: "navigate", path: "/legal/cgu", label: "Lire les CGU" },
  legal: { type: "navigate", path: "/aide", label: "Ouvrir l'aide" },
};

export function refusalAnswer(r: Refusal, text: string): Answer {
  let effects: UiEffect[] = REFUSAL_LINKS[r] ? [REFUSAL_LINKS[r]!] : [];
  if (r === "forbidden_action") {
    const t = fold(text);
    if (/abonnement|formule|resili/.test(t)) effects = [{ type: "navigate", path: "/app/abonnement", label: "Ouvrir « Abonnement »" }];
    else if (/mot de passe|e-?mail|iban|stripe/.test(t)) effects = [{ type: "navigate", path: "/app/compte", label: "Ouvrir « Mon compte »" }];
    else if (/paie|paiement|reception|litige/.test(t)) effects = [{ type: "navigate", path: "/app/acheter/achats", label: "Ouvrir « Mes achats »" }];
  }
  return { text: REFUSALS[r], cards: [], effects, sources: [], state: r === "distress" ? "alert" : "sorry", answered: true, topic: `refus:${r}`, toolCalls: [] };
}

export function unknownAnswer(): Answer {
  return { text: `Je ne sais pas répondre à cette question avec certitude. ${HUMAN}`, cards: [], effects: [], sources: [], state: "sorry", answered: false, topic: null, toolCalls: [] };
}

type Intent = { re: RegExp; run: (ctx: AgentCtx, q: string, raw: string) => Promise<Answer | null> };

const amount = (raw: string): number | null => {
  const m = /(\d[\d\s.,]*)\s?(?:€|euros?|eur\b)/i.exec(raw) ?? /\b(?:lot|vente|montant)\s+de\s+(\d[\d\s.,]*)/i.exec(raw);
  if (!m) return null;
  const n = Number(m[1]!.replace(/\s/g, "").replace(/\.(?=\d{3}\b)/g, "").replace(",", "."));
  return Number.isFinite(n) && n > 0 ? n : null;
};

const src = (r: ToolResult) => (r.ok ? (r.sources ?? []).filter((s): s is { title: string; link: string } => !!s.link) : []);
const ok = (text: string, r: ToolResult, name: string, topic: string, state: Answer["state"] = "answering"): Answer => ({
  text,
  cards: r.ok ? (r.cards ?? []) : [],
  effects: r.effects ?? [],
  sources: src(r),
  state,
  answered: true,
  topic,
  toolCalls: [name],
});
const failed = (r: ToolResult, name: string, topic: string): Answer => ({
  text: r.ok ? "" : r.message,
  cards: [],
  effects: r.effects ?? [],
  sources: [],
  state: r.ok ? "answering" : r.error === "forecast_not_in_plan" ? "alert" : "sorry",
  answered: !r.ok && ["forecast_not_in_plan", "login_required", "not_found", "no_org"].includes(r.error),
  topic,
  toolCalls: [name],
});

async function call(ctx: AgentCtx, name: string, args: unknown, topic: string, fmt: (d: never) => string, state: Answer["state"] = "answering"): Promise<Answer> {
  const r = await runTool(ctx, name, args);
  if (!r.ok) return failed(r, name, topic);
  return ok(fmt(r.data as never), r, name, topic, state);
}

const INTENTS: Intent[] = [
  {
    re: /\b(seuil|rentab)/,
    run: (ctx) => call(ctx, "break_even_volume", {}, "formules-frais", (d: { seuil_mensuel: string; calcul: string }) => `L'abonnement Volume devient plus avantageux que la commission Essentiel à partir d'environ ${d.seuil_mensuel} de ventes par mois (${d.calcul}). C'est une estimation indicative.`),
  },
  {
    re: /\bfrais\b|\bcommission\b|\btotal acheteur\b|\bnet vendeur\b/,
    run: async (ctx, _q, raw) => {
      const m = amount(raw);
      if (!m) return null;
      return call(ctx, "simulate_fees", { montant: m }, "formules-frais", (d: { prix_lot: string; frais_service_acheteur: string; total_acheteur: string; commission_vendeur: string; net_vendeur: string; hypotheses: string[] }) =>
        `Pour un lot à ${d.prix_lot} : l'acheteur paie ${d.total_acheteur} (dont ${d.frais_service_acheteur} de frais de service) ; le vendeur reçoit ${d.net_vendeur} (commission ${d.commission_vendeur}). Estimation indicative — hypothèses : ${d.hypotheses.join(", ")}.`,
      );
    },
  },
  {
    re: /\b(sap|divalto)\b/,
    run: (ctx, q) => {
      const f = /divalto/.test(q) ? "divalto" : "sap";
      return call(ctx, "get_feature_status", { feature: f }, "erp-api", (d: { connecteur: string; statut: string }) => `Le connecteur ${d.connecteur} est actuellement : ${d.statut}. Vous pouvez demander à être prévenu sur la page du connecteur ERP.`);
    },
  },
  {
    re: /\b(ma formule|mon abonnement|mon offre|quelle formule ai|ma formule inclut)\b/,
    run: (ctx) => call(ctx, "get_my_plan", {}, "formules-frais", (d: { formule: string; inclut: string[] }) => `Votre formule est ${d.formule}. Elle inclut : ${d.inclut.join(" ; ")}.`),
  },
  {
    re: /\b(combien (ca|ça) coute|combien coute|tarifs?|prix (de l'|d'un |de l)?abonnement|prix (de la |d'une )?formule|prix (de |du )?(volume|essentiel|connecte)|abonnement (volume|essentiel|connecte)|cout (de l'|d'un )?abonnement)\b/,
    run: async (ctx, q) => {
      const r = await runTool(ctx, "get_pricing", {});
      if (!r.ok) return failed(r, "get_pricing", "formules-frais");
      const d = r.data as { formules: { formule: string; prix_mensuel: string; commission_vendeur: string; installation: string | null }[]; frais_service_acheteur: string };
      const named = d.formules.find((f) => q.includes(fold(f.formule)));
      const text = named
        ? `La formule ${named.formule} coûte ${named.prix_mensuel} par mois${named.installation ? `, plus ${named.installation} d'installation` : ""}, avec une commission vendeur de ${named.commission_vendeur}.`
        : `Inscription et dépôt d'annonces sont gratuits. Formules vendeur : ${d.formules.map((f) => `${f.formule} ${f.prix_mensuel}/mois (commission ${f.commission_vendeur})`).join(", ")}. Côté acheteur, pas d'abonnement : ${d.frais_service_acheteur} de frais de service.`;
      return ok(text, r, "get_pricing", "formules-frais");
    },
  },
  {
    re: /\b(a retirer|à retirer|enlevement cette semaine|retirer cette semaine)\b/,
    run: (ctx) => call(ctx, "get_my_transactions", { statut: "a_retirer" }, "paiement-securite", (d: { nombre: number; transactions: { reference: string; role: string }[] }) => (d.nombre ? `Vous avez ${d.nombre} transaction(s) à retirer : ${d.transactions.map((t) => `${t.reference} (${t.role})`).join(", ")}.` : "Rien n'est à retirer pour le moment.")),
  },
  {
    re: /\b(gagne|gagné|encaisse|chiffre) (ce|le) mois\b|\bcombien ai-je gagne\b/,
    run: (ctx) => call(ctx, "get_my_transactions", { role: "vente", periode_jours: 30 }, "paiement-securite", (d: { nombre: number; net_vendeur_encaisse_sur_la_selection: string }) => `Sur les 30 derniers jours : ${d.nombre} vente(s), dont ${d.net_vendeur_encaisse_sur_la_selection} net vendeur sur les ventes réceptionnées ou libérées.`),
  },
  {
    re: /\b(lot-\d{4}-[a-z0-9]{4,6})\b|\bmon lot\b|\blot (est-il|est il) en ligne\b/,
    run: async (ctx, _q, raw) => {
      const ref = /\b(LOT-\d{4}-[A-Z0-9]{4,6})\b/i.exec(raw)?.[1] ?? ctx.page.lotId ?? null;
      if (!ref) return call(ctx, "get_my_lots", {}, "parcours-vendeur", (d: { total: number; lots: { reference: string; statut: string }[] }) => (d.total ? `Vous avez ${d.total} lot(s). Les plus récents : ${d.lots.slice(0, 4).map((l) => `${l.reference} (${l.statut})`).join(", ")}.` : "Vous n'avez pas encore de lot."));
      return call(ctx, "get_lot_status", { lot: ref }, "parcours-vendeur", (d: { reference: string; statut: string; en_ligne: boolean; transaction: string | null }) => `Le lot ${d.reference} est : ${d.statut}${d.en_ligne ? " (il est en ligne)" : ""}${d.transaction ? `. Transaction : ${d.transaction}` : ""}.`);
    },
  },
  {
    re: /\bmes lots\b/,
    run: (ctx) => call(ctx, "get_my_lots", {}, "parcours-vendeur", (d: { total: number; lots: { reference: string; statut: string }[] }) => (d.total ? `Vous avez ${d.total} lot(s). Les plus récents : ${d.lots.slice(0, 4).map((l) => `${l.reference} (${l.statut})`).join(", ")}.` : "Vous n'avez pas encore de lot.")),
  },
  {
    re: /\bmes alertes\b|\bquelles alertes\b/,
    run: (ctx) => call(ctx, "get_my_alerts", {}, "parcours-acheteur", (d: { alertes: { matiere: string; rayon_km: number; active: boolean }[] }) => (d.alertes.length ? `Vous avez ${d.alertes.length} alerte(s) : ${d.alertes.map((a) => `${a.matiere} à ${a.rayon_km} km${a.active ? "" : " (en pause)"}`).join(", ")}.` : "Vous n'avez pas encore d'alerte.")),
  },
  {
    re: /\b(verdict|orange|rouge|couvrir mon besoin|prochain depot|prochain dépôt|prevision|prévision|mon besoin)\b/,
    run: async (ctx, q) => {
      if (!ctx.userId) {
        // Visiteur : pas de données personnelles ; question générale (« comment ça marche ») → base de connaissances.
        if (!/\b(mon|ma|mes)\b/.test(q)) return null;
        return { text: "Les prévisions d'approvisionnement sont calculées pour les besoins de votre entreprise : connectez-vous (ou créez un compte gratuit), puis passez à la formule Connecté pour voir votre verdict et vos dates de dépôt probables.", state: "answering", cards: [], effects: [{ type: "navigate", path: "/connexion", label: "Se connecter" }], sources: [], answered: true, topic: "flux-previsions", toolCalls: [] };
      }
      if (!ctx.ent?.canForecast) {
        const r = await runTool(ctx, "get_need_verdict", {});
        return {
          ...failed(r, "get_need_verdict", "flux-previsions"),
          text: "Les prévisions d'approvisionnement (verdict, dates de dépôt, scénarios) font partie de la formule Connecté : votre formule actuelle ne les inclut pas, donc je ne peux pas vous donner de chiffres. Avec Connecté, vous voyez vos chances de couvrir votre besoin, le manque possible et quoi faire. L'aperçu vous montre à quoi cela ressemble.",
        };
      }
      return call(ctx, "get_need_verdict", {}, "verdict-approvisionnement", (d: { besoin: string; verdict: string; phrase: string; recommandations: string[]; mention: string; demo?: boolean }) =>
        `Besoin « ${d.besoin} » : verdict ${d.verdict}. ${d.phrase}${/couvrir|que faire/.test(q) && d.recommandations.length ? ` Ce que vous pouvez faire : ${d.recommandations.join(" ; ")}.` : ""} (${d.mention}${d.demo ? ", données de démonstration" : ""}).`,
      );
    },
  },
  {
    re: /\b(parler a un humain|parler à un humain|contacter l'equipe|contacter l'équipe|support|signaler un probleme|signaler un problème)\b/,
    run: async () => ({ text: `Bien sûr. ${HUMAN} Votre message part avec le contexte de la page, après votre accord.`, cards: [], effects: [], sources: [], state: "answering", answered: true, topic: "support", toolCalls: [] }),
  },
  {
    re: /\b(qui es-tu|qui etes-vous|tu es un humain|etes-vous un humain|es-tu un robot|t'es qui)\b/,
    run: async () => ({ text: "Je suis Chuti, la cigogne assistante IA de La Bonne Chute : un assistant IA, pas un humain. Je réponds à partir de la base de connaissances du site et de vos données, avec vos droits. Pour parler à une personne, utilisez « Parler à un humain ».", cards: [], effects: [], sources: [{ title: "Vos données et Chuti", link: "/aide/chuti" }], state: "answering", answered: true, topic: "chuti", toolCalls: [] }),
  },
];

/** Intention reconnue → réponse par outil. null = pas d'intention (le moteur passera à la recherche). */
export async function intentAnswer(ctx: AgentCtx, raw: string): Promise<Answer | null> {
  const q = fold(raw);
  for (const i of INTENTS) {
    if (!i.re.test(q)) continue;
    const a = await i.run(ctx, q, raw);
    if (a) return a;
  }
  return null;
}

/** Réponse « mode simplifié » complète : intention, sinon passages de la base de connaissances, sinon « je ne sais pas ». */
export async function faqAnswer(ctx: AgentCtx, raw: string): Promise<Answer> {
  const direct = await intentAnswer(ctx, raw);
  if (direct) return direct;
  const r = await runTool(ctx, "search_knowledge", { query: raw.slice(0, 300) });
  if (!r.ok) return unknownAnswer();
  const hits = r.data as { article: string; section: string; texte: string; lien: string | null; a_valider?: boolean }[];
  const first = hits[0]!;
  const others = hits.slice(1, 3);
  return {
    text: first.texte.split("\n").slice(0, 4).join("\n"),
    cards: others.length ? [{ type: "passages", items: others.map((h) => ({ title: `${h.article} — ${h.section}`, text: h.texte.slice(0, 280), link: h.lien })) }] : [],
    effects: [],
    sources: src(r),
    state: "answering",
    answered: true,
    topic: first.lien,
    toolCalls: ["search_knowledge"],
  };
}
