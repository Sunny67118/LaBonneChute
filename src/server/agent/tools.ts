import "server-only";
import { z } from "zod";
import { getDb } from "../db";
import { getPricingGrid } from "../entitlements";
import { listNeeds, needDetail } from "../supply";
import { buyerSource } from "../flows";
import { getGlossary } from "../glossary";
import { computeFees, compareWithRecycler, subscriptionBreakEvenCents, type PlanCode } from "@/lib/pricing";
import { PLAN_FEATURE_LABELS, PLAN_LABELS, planFeatures, type Entitlements } from "@/lib/entitlements";
import { LOT_STATUS_LABELS, TX_STATUS_LABELS, type LotStatus, type TxStatus } from "@/lib/lot-status";
import { eur, materialLabel, MATERIALS, FORMS } from "@/lib/format";
import { AGENT_ANCHORS, AGENT_ROUTES, ROUTE_BY_ID, routeOfPath } from "@/lib/agent/routes";
import { asData } from "@/lib/agent/guard";
import { fillVariables, type Audience } from "@/lib/agent/kb";
import { verdictLevel, verdictSentence } from "@/components/supply/verdict";
import { searchKnowledge } from "./retrieval";
import { erpStatuses, pct, pricingFacts, resolveVariables } from "./variables";
import { proposeAction } from "./actions";
import type { Card, PageContext, UiEffect } from "./types";

/**
 * Outils de Chuti (§ Q7). Chaque outil : schéma Zod, autorisation côté serveur, résultat réduit au nécessaire.
 * L'ORGANISATION EST TOUJOURS CELLE DE LA SESSION (ctx), jamais un paramètre fourni par le modèle ou l'utilisateur.
 * Les outils « propose_* » n'exécutent rien : ils renvoient une action à confirmer par un clic (actions.ts).
 */
export interface AgentCtx {
  userId: string | null;
  orgId: string | null;
  orgCanSell: boolean;
  orgCanBuy: boolean;
  isAdmin: boolean;
  ent: Entitlements | null;
  audiences: Audience[];
  demo: boolean;
  page: PageContext;
  conversationId: string | null;
}

export type ToolResult =
  | { ok: true; data: unknown; cards?: Card[]; effects?: UiEffect[]; sources?: { title: string; link: string | null }[] }
  | { ok: false; error: string; message: string; effects?: UiEffect[] };

interface ToolDef<S extends z.ZodType> {
  name: string;
  description: string;
  schema: S;
  /** Exige une session (et une organisation pour « org »). */
  auth?: "user" | "org";
  run: (ctx: AgentCtx, args: z.infer<S>) => Promise<ToolResult>;
}

const tool = <S extends z.ZodType>(d: ToolDef<S>) => d;
const none = z.object({});
const fail = (error: string, message: string, effects?: UiEffect[]): ToolResult => ({ ok: false, error, message, effects });
const LOGIN = () => fail("login_required", "Il faut être connecté pour cela.", [{ type: "navigate", path: "/connexion", label: "Se connecter" }]);
const navTo = (id: string): UiEffect => {
  const r = ROUTE_BY_ID.get(id)!;
  return { type: "navigate", path: r.path, label: `Ouvrir « ${r.label} »` };
};

/** Accès aux prévisions (§ N1) : uniquement si la formule l'autorise ; sinon erreur explicite, AUCUN chiffre. */
const FORECAST_LOCKED = () =>
  fail("forecast_not_in_plan", "Les prévisions d'approvisionnement ne sont pas incluses dans votre formule. Elles font partie de la formule Connecté.", [
    { type: "navigate", path: "/app/acheter/approvisionnement", label: "Voir l'aperçu" },
    { type: "navigate", path: "/app/abonnement", label: "Voir les formules" },
  ]);

const lotRef = z.string().trim().min(3).max(60).describe("Référence du lot telle qu'affichée (ex. LOT-2612-7KQ3) ou son identifiant");

async function findOwnLot(ctx: AgentCtx, ref: string) {
  const db = await getDb();
  const isUuid = /^[0-9a-f-]{36}$/i.test(ref);
  // Uniquement les lots de l'organisation de la session.
  return db.one<{ id: string; reference: string; title: string; status: LotStatus; material: string; estimated_weight_kg: string; price_per_t_cents: string; total_price_cents: string; description: string | null; published_at: string | null; created_at: string; agent_draft: boolean }>(
    `select id, reference, title, status, material, estimated_weight_kg, price_per_t_cents, total_price_cents, description, published_at, created_at, agent_draft
     from lots where seller_org_id = $1 and ${isUuid ? "id = $2::uuid" : "upper(reference) = upper($2)"}`,
    [ctx.orgId, ref],
  );
}

export const READ_TOOLS = [
  tool({
    name: "search_knowledge",
    description: "Cherche dans la base de connaissances du site (fonctionnement, règles, parcours, aide). À utiliser pour toute question sur le site.",
    schema: z.object({ query: z.string().trim().min(2).max(300) }),
    async run(ctx, { query }) {
      const hits = await searchKnowledge(query, ctx.audiences, 4);
      if (!hits.length) return fail("no_result", "Rien de pertinent dans la base de connaissances.");
      const vars = await resolveVariables();
      return {
        ok: true,
        data: hits.map((h) => ({ article: h.titre, section: h.heading, texte: fillVariables(h.text, vars), lien: h.link, a_valider: h.a_valider || undefined })),
        sources: hits.map((h) => ({ title: h.titre, link: h.link })),
      };
    },
  }),
  tool({
    name: "get_pricing",
    description: "Grille tarifaire actuelle : formules, prix mensuels, frais d'installation, commissions vendeur, frais acheteur, option RSE.",
    schema: none,
    async run() {
      const f = await pricingFacts();
      return {
        ok: true,
        data: {
          formules: f.plans.map((p) => ({ formule: p.label, porte_entree: p.entryDoor, prix_mensuel: eur(p.monthlyCents, { decimals: false }), installation: p.setupCents ? eur(p.setupCents, { decimals: false }) : null, commission_vendeur: pct(p.commissionRate), inclus: planFeatures(p.code).map((x) => PLAN_FEATURE_LABELS[x]) })),
          frais_service_acheteur: pct(f.buyerFeeRate),
          option_rse_complet_essentiel: `${eur(f.rseOptionMonthlyCents, { decimals: false })}/mois`,
          premier_mois_offert: f.firstMonthFree,
          note: "Grille indicative lue dans la configuration du site.",
        },
        cards: [{ type: "plans", plans: f.plans.map((p) => ({ label: p.label, monthly: eur(p.monthlyCents, { decimals: false }), commission: pct(p.commissionRate) })), buyerFee: pct(f.buyerFeeRate) }],
        sources: [{ title: "Tarifs", link: "/tarifs" }],
      };
    },
  }),
  tool({
    name: "get_my_plan",
    description: "Formule de l'organisation de l'utilisateur connecté et ce qu'elle inclut (droits).",
    schema: none,
    auth: "org",
    async run(ctx) {
      const e = ctx.ent!;
      return {
        ok: true,
        data: {
          formule: PLAN_LABELS[e.plan],
          formule_souscrite: PLAN_LABELS[e.subscribedPlan],
          inclut: planFeatures(e.plan).map((x) => PLAN_FEATURE_LABELS[x]),
          previsions: e.canForecast,
          commission_vendeur: pct(e.sellerCommissionRate),
          essai_en_cours: e.inTrial,
          changement_programme: e.pendingPlan ? PLAN_LABELS[e.pendingPlan] : null,
        },
        cards: [{ type: "plan", label: PLAN_LABELS[e.plan], features: planFeatures(e.plan).map((x) => PLAN_FEATURE_LABELS[x]) }],
        sources: [{ title: "Abonnement", link: "/app/abonnement" }],
      };
    },
  }),
  tool({
    name: "get_feature_status",
    description: "Statut d'une fonctionnalité ou d'une intégration : connecteur SAP, connecteur Divalto, prévisions, API.",
    schema: z.object({ feature: z.enum(["sap", "divalto", "previsions", "api", "webhooks", "import_excel"]) }),
    async run(ctx, { feature }) {
      if (feature === "sap" || feature === "divalto") {
        const s = await erpStatuses();
        return { ok: true, data: { connecteur: feature === "sap" ? "SAP" : "Divalto", statut: s[feature] }, sources: [{ title: "Connecteur ERP", link: "/connecteur-erp" }] };
      }
      const f = await pricingFacts();
      const map: Record<string, string> = { previsions: "forecast", api: "entry_api", webhooks: "webhooks", import_excel: "entry_excel" };
      const plans = f.plans.filter((p) => (feature === "previsions" ? f.forecastPlans.includes(p.label) : planFeatures(p.code).includes(map[feature] as never))).map((p) => p.label);
      return { ok: true, data: { fonctionnalite: feature, disponible_dans: plans, incluse_pour_vous: ctx.ent ? (feature === "previsions" ? ctx.ent.canForecast : planFeatures(ctx.ent.plan).includes(map[feature] as never)) : null }, sources: [{ title: "Tarifs", link: "/tarifs" }] };
    },
  }),
  tool({
    name: "simulate_gain",
    description: "Estimation indicative du gain d'une vente sur La Bonne Chute par rapport au ferrailleur (prix en €/tonne).",
    schema: z.object({
      tonnes: z.number().positive().max(10_000),
      prix_ferrailleur: z.number().min(-1000).max(100_000).describe("€/t reçus du ferrailleur (négatif si l'évacuation est payante)"),
      prix_vente: z.number().min(0).max(100_000).describe("€/t de vente envisagé"),
      formule: z.enum(["essentiel", "volume", "connecte"]).optional(),
    }),
    async run(ctx, a) {
      const grid = await getPricingGrid();
      const plan: PlanCode = a.formule ?? ctx.ent?.plan ?? "essentiel";
      const rate = grid.sellerCommissionRates[plan];
      const c = compareWithRecycler(a.tonnes, { min: a.prix_ferrailleur, max: a.prix_ferrailleur }, { min: a.prix_vente, max: a.prix_vente }, rate);
      const hyp = [`${a.tonnes} t`, `ferrailleur ${a.prix_ferrailleur} €/t`, `vente ${a.prix_vente} €/t`, `formule ${PLAN_LABELS[plan]} (commission ${pct(rate)})`];
      return {
        ok: true,
        data: { au_ferrailleur: eur(c.recyclerCents.min), vente: eur(c.saleCents.min), commission: eur(c.commissionCents.min), net_vendeur: eur(c.netCents.min), gain: eur(c.gainCents.min), hypotheses: hyp, mention: "estimation indicative" },
        cards: [{ type: "simulation", title: "Gain estimé", before: { label: "Au ferrailleur", value: eur(c.recyclerCents.min) }, after: { label: "Net avec La Bonne Chute", value: eur(c.netCents.min) }, delta: eur(c.gainCents.min), hypotheses: hyp }],
      };
    },
  }),
  tool({
    name: "simulate_fees",
    description: "Calcule les frais d'une vente (montant du lot en euros) avec la grille actuelle : total acheteur, frais de service, commission et net vendeur.",
    schema: z.object({ montant: z.number().positive().max(10_000_000).describe("Prix du lot en euros"), formule: z.enum(["essentiel", "volume", "connecte"]).optional() }),
    async run(ctx, a) {
      const grid = await getPricingGrid();
      const plan: PlanCode = a.formule ?? ctx.ent?.plan ?? "essentiel";
      const f = computeFees(Math.round(a.montant * 100), { buyerFeeRate: grid.buyerFeeRate, sellerCommissionRate: grid.sellerCommissionRates[plan] });
      const hyp = [`lot à ${eur(f.lotPriceCents)}`, `formule du vendeur : ${PLAN_LABELS[plan]}`, "sans livraison"];
      return {
        ok: true,
        data: { prix_lot: eur(f.lotPriceCents), frais_service_acheteur: eur(f.buyerFeeCents), total_acheteur: eur(f.buyerTotalCents), commission_vendeur: eur(f.sellerCommissionCents), net_vendeur: eur(f.sellerNetCents), hypotheses: hyp, mention: "estimation indicative" },
        cards: [{ type: "simulation", title: "Frais estimés", before: { label: "Total acheteur", value: eur(f.buyerTotalCents) }, after: { label: "Net vendeur", value: eur(f.sellerNetCents) }, hypotheses: hyp }],
        sources: [{ title: "Tarifs", link: "/tarifs" }],
      };
    },
  }),
  tool({
    name: "break_even_volume",
    description: "Seuil de ventes mensuelles à partir duquel l'abonnement Volume coûte moins que la commission Essentiel.",
    schema: none,
    async run() {
      const f = await pricingFacts();
      const ess = f.plans.find((p) => p.code === "essentiel")!;
      const vol = f.plans.find((p) => p.code === "volume")!;
      const be = subscriptionBreakEvenCents(vol.monthlyCents, ess.commissionRate);
      const hyp = [`abonnement Volume ${eur(vol.monthlyCents, { decimals: false })}/mois`, `commission Essentiel ${pct(ess.commissionRate)}`];
      return {
        ok: true,
        data: { seuil_mensuel: Number.isFinite(be) ? eur(be, { decimals: false }) : null, calcul: `${eur(vol.monthlyCents, { decimals: false })} ÷ ${pct(ess.commissionRate)}`, hypotheses: hyp, mention: "estimation indicative" },
        cards: [{ type: "simulation", title: "Seuil de rentabilité de Volume", before: { label: "Ventes par mois", value: Number.isFinite(be) ? `≈ ${eur(be, { decimals: false })}` : "—" }, hypotheses: hyp }],
        sources: [{ title: "Tarifs", link: "/tarifs" }],
      };
    },
  }),
  tool({
    name: "get_my_lots",
    description: "Lots de l'organisation de l'utilisateur (statut, période en jours).",
    schema: z.object({ statut: z.enum(["brouillon", "publie", "reserve", "paye", "a_retirer", "livre", "receptionne", "cloture", "expire", "annule", "litige"]).optional(), periode_jours: z.number().int().min(1).max(365).optional() }),
    auth: "org",
    async run(ctx, a) {
      const db = await getDb();
      const rows = await db.query<{ reference: string; title: string; status: LotStatus; estimated_weight_kg: string; total_price_cents: string; agent_draft: boolean; created_at: string }>(
        `select reference, title, status, estimated_weight_kg, total_price_cents, agent_draft, created_at from lots where seller_org_id = $1
         and ($2::text is null or status = $2) and ($3::int is null or created_at > now() - ($3 || ' days')::interval) order by created_at desc limit 8`,
        [ctx.orgId, a.statut ?? null, a.periode_jours ?? null],
      );
      const count = await db.one<{ n: number }>(`select count(*)::int n from lots where seller_org_id = $1 and ($2::text is null or status = $2)`, [ctx.orgId, a.statut ?? null]);
      return {
        ok: true,
        data: { total: count?.n ?? 0, lots: rows.map((r) => ({ reference: r.reference, titre: asData("titre", r.title, 80).text, statut: r.agent_draft && r.status === "brouillon" ? "Brouillon à confirmer" : LOT_STATUS_LABELS[r.status], poids_kg: Math.round(Number(r.estimated_weight_kg)), prix: eur(r.total_price_cents, { decimals: false }) })), demo: ctx.demo || undefined },
        cards: rows.slice(0, 4).map((r) => ({ type: "lot", reference: r.reference, title: r.title, status: r.agent_draft && r.status === "brouillon" ? "Brouillon à confirmer" : LOT_STATUS_LABELS[r.status], link: "/app/vendre/lots" })),
        sources: [{ title: "Mes lots", link: "/app/vendre/lots" }],
      };
    },
  }),
  tool({
    name: "get_lot_status",
    description: "Statut d'un lot de l'organisation de l'utilisateur (refusé pour tout lot d'une autre organisation).",
    schema: z.object({ lot: lotRef }),
    auth: "org",
    async run(ctx, { lot }) {
      const l = await findOwnLot(ctx, lot);
      if (!l) return fail("not_found", "Je ne trouve pas ce lot parmi ceux de votre organisation.");
      const db = await getDb();
      const tx = await db.one<{ status: TxStatus }>("select status from transactions where lot_id = $1 and status not in ('annule') order by created_at desc limit 1", [l.id]);
      const d = asData("description", l.description, 200);
      return {
        ok: true,
        data: {
          reference: l.reference,
          titre: asData("titre", l.title, 80).text,
          statut: l.agent_draft && l.status === "brouillon" ? "Brouillon à confirmer (préparé par l'assistant)" : LOT_STATUS_LABELS[l.status],
          en_ligne: l.status === "publie",
          transaction: tx ? TX_STATUS_LABELS[tx.status] : null,
          description: d.text,
          contenu_suspect: d.suspicious || undefined,
          demo: ctx.demo || undefined,
        },
        cards: [{ type: "lot", reference: l.reference, title: l.title, status: LOT_STATUS_LABELS[l.status], link: `/app/vendre/lots/${l.id}` }],
        sources: [{ title: "Mes lots", link: `/app/vendre/lots/${l.id}` }],
      };
    },
  }),
  tool({
    name: "get_my_transactions",
    description: "Ventes et achats de l'organisation (statut, montant, sans aucune coordonnée de l'autre partie). Utile pour « qu'est-ce qui est à retirer », « combien ai-je gagné ce mois-ci ».",
    schema: z.object({ statut: z.enum(["en_attente_paiement", "paye", "a_retirer", "livre", "receptionne", "libere", "litige", "annule"]).optional(), role: z.enum(["vente", "achat"]).optional(), periode_jours: z.number().int().min(1).max(365).optional() }),
    auth: "org",
    async run(ctx, a) {
      const db = await getDb();
      const rows = await db.query<{ reference: string; status: TxStatus; seller: boolean; lot_price_cents: string; seller_net_cents: string; buyer_total_cents: string; pickup_slot: string | null; created_at: string }>(
        `select t.reference, t.status, t.seller_org_id = $1 as seller, t.lot_price_cents, t.seller_net_cents, t.buyer_total_cents, t.pickup_slot, t.created_at
         from transactions t where (t.seller_org_id = $1 or t.buyer_org_id = $1)
           and ($2::text is null or t.status = $2)
           and ($3::text is null or ($3 = 'vente' and t.seller_org_id = $1) or ($3 = 'achat' and t.buyer_org_id = $1))
           and ($4::int is null or t.created_at > now() - ($4 || ' days')::interval)
         order by t.created_at desc limit 20`,
        [ctx.orgId, a.statut ?? null, a.role ?? null, a.periode_jours ?? null],
      );
      const net = rows.filter((r) => r.seller && ["receptionne", "libere"].includes(r.status)).reduce((s, r) => s + Number(r.seller_net_cents), 0);
      return {
        ok: true,
        data: {
          nombre: rows.length,
          net_vendeur_encaisse_sur_la_selection: eur(net),
          transactions: rows.slice(0, 10).map((r) => ({ reference: r.reference, role: r.seller ? "vente" : "achat", statut: TX_STATUS_LABELS[r.status], montant: eur(r.seller ? r.seller_net_cents : r.buyer_total_cents), creneau: r.pickup_slot })),
          demo: ctx.demo || undefined,
        },
        sources: [{ title: a.role === "achat" ? "Mes achats" : "Mes ventes", link: a.role === "achat" ? "/app/acheter/achats" : "/app/vendre/ventes" }],
      };
    },
  }),
  tool({
    name: "get_my_alerts",
    description: "Alertes acheteur de l'organisation.",
    schema: none,
    auth: "org",
    async run(ctx) {
      const db = await getDb();
      const rows = await db.query<{ material: string; form: string | null; radius_km: number; frequency: string; active: boolean; max_price_per_t_cents: string | null }>("select material, form, radius_km, frequency, active, max_price_per_t_cents from buyer_alerts where organization_id = $1 order by created_at desc limit 20", [ctx.orgId]);
      return { ok: true, data: { alertes: rows.map((r) => ({ matiere: materialLabel(r.material), forme: r.form, rayon_km: r.radius_km, frequence: r.frequency === "daily" ? "une fois par jour" : "immédiate", active: r.active, prix_max_t: r.max_price_per_t_cents ? eur(r.max_price_per_t_cents, { decimals: false }) : null })) }, sources: [{ title: "Mes alertes", link: "/app/acheter/alertes" }] };
    },
  }),
  tool({
    name: "get_my_needs",
    description: "Besoins d'approvisionnement (« Mon besoin ») de l'organisation, avec le verdict si la formule inclut les prévisions.",
    schema: none,
    auth: "org",
    async run(ctx) {
      if (!ctx.ent?.canForecast) return FORECAST_LOCKED();
      const needs = await listNeeds(ctx.orgId!);
      return {
        ok: true,
        data: {
          besoins: needs.map((n) => {
            const lvl = verdictLevel(n.coverage?.probability, 0.9, (n.links ?? 0) > 0);
            return { id: n.id, nom: n.name, matiere: materialLabel(n.material), verdict: { ok: "vert (couvert)", watch: "orange (à surveiller)", risk: "rouge (risque de manque)", unknown: "à compléter" }[lvl] };
          }),
          demo: ctx.demo || undefined,
        },
        sources: [{ title: "Approvisionnement", link: "/app/acheter/approvisionnement" }],
      };
    },
  }),
  tool({
    name: "get_need_verdict",
    description: "Explique le verdict d'un besoin (vert, orange, rouge) : probabilité de couverture, manque, dépendance, recommandations. Réservé aux formules avec prévisions.",
    schema: z.object({ besoin: z.string().trim().max(80).optional().describe("Identifiant ou nom du besoin ; vide = celui ouvert à l'écran ou le premier") }),
    auth: "org",
    async run(ctx, { besoin }) {
      if (!ctx.ent?.canForecast) return FORECAST_LOCKED();
      const needs = await listNeeds(ctx.orgId!);
      const want = besoin || ctx.page.needId || "";
      const n = needs.find((x) => x.id === want) ?? needs.find((x) => want && x.name.toLowerCase().includes(want.toLowerCase())) ?? needs[0];
      if (!n) return fail("not_found", "Vous n'avez pas encore de besoin enregistré.", [navTo("besoins")]);
      const d = await needDetail(ctx.orgId!, n.id);
      if (!d) return fail("not_found", "Besoin introuvable.");
      const c = d.coverage;
      const lvl = verdictLevel(c.probability, 0.9, c.sources.length > 0);
      return {
        ok: true,
        data: {
          besoin: n.name,
          verdict: { ok: "vert", watch: "orange", risk: "rouge", unknown: "à compléter" }[lvl],
          phrase: verdictSentence(lvl, { probability: c.probability, qtyKg: Number(n.qty_kg_per_period), periodWeeks: n.period_weeks, horizon: c.horizon, shortfallKg: c.shortfallP50 }),
          probabilite_couverture: `${Math.round(c.probability * 100)} %`,
          manque_cas_probable_kg: Math.round(c.shortfallP50),
          source_dominante: c.dominant ? { part: `${Math.round(c.dominant.share * 100)} %` } : null,
          recommandations: c.recommendations.slice(0, 3).map((r) => r.text),
          nombre_sources: c.sources.length,
          mention: "prévision informative, sans engagement des vendeurs",
          demo: c.demo || ctx.demo || undefined,
        },
        effects: [{ type: "highlight", anchor: "appro-verdict" }],
        sources: [{ title: "Approvisionnement", link: `/app/acheter/approvisionnement/${n.id}` }],
      };
    },
  }),
  tool({
    name: "get_glossary",
    description: "Définition simple d'un terme du site (source régulière, cas prudent, couverture, part captable, etc.).",
    schema: z.object({ term: z.string().trim().min(2).max(60) }),
    async run(_ctx, { term }) {
      const all = await getGlossary();
      const f = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "");
      const t = all.find((g) => f(g.term) === f(term)) ?? all.find((g) => f(g.term).includes(f(term)) || f(term).includes(f(g.term)));
      if (!t) return fail("no_result", "Ce terme n'est pas dans le glossaire.");
      return { ok: true, data: { terme: t.term, definition: t.definition }, sources: [{ title: "Glossaire", link: "/aide/glossaire" }] };
    },
  }),
  tool({
    name: "navigate_to",
    description: `Propose un lien interne sûr vers une page déclarée. route_id parmi : ${AGENT_ROUTES.map((r) => r.id).join(", ")}.`,
    schema: z.object({ route_id: z.string().max(40) }),
    async run(ctx, { route_id }) {
      const r = ROUTE_BY_ID.get(route_id);
      if (!r) return fail("unknown_route", "Page inconnue.");
      if (r.audience === "admin" && !ctx.isAdmin) return fail("forbidden", "Page réservée à l'équipe.");
      if (r.audience === "user" && !ctx.userId) return LOGIN();
      return { ok: true, data: { page: r.label, lien: r.path }, effects: [navTo(r.id)] };
    },
  }),
  tool({
    name: "start_tutorial",
    description: "Ouvre un tutoriel dessiné : photo (déclarer par photo), csv (import Excel), erp (connecteur), previsions.",
    schema: z.object({ id: z.enum(["photo", "csv", "erp", "previsions"]) }),
    async run(_ctx, { id }) {
      return { ok: true, data: { tutoriel: id, lien: `/aide/tutoriels#${id}` }, effects: [{ type: "navigate", path: `/aide/tutoriels#${id}`, label: "Ouvrir le tutoriel" }] };
    },
  }),
  tool({
    name: "highlight_anchor",
    description: `Met en surbrillance un élément déclaré de l'interface. anchor_id parmi : ${Object.keys(AGENT_ANCHORS).join(", ")}.`,
    schema: z.object({ anchor_id: z.string().max(40) }),
    async run(_ctx, { anchor_id }) {
      if (!(anchor_id in AGENT_ANCHORS)) return fail("unknown_anchor", "Élément inconnu.");
      return { ok: true, data: { element: AGENT_ANCHORS[anchor_id] }, effects: [{ type: "highlight", anchor: anchor_id }] };
    },
  }),
  tool({
    name: "get_page_help",
    description: "Aide sur la page affichée (ou une page déclarée) : à quoi elle sert et les passages de la base de connaissances associés.",
    schema: z.object({ page_id: z.string().max(40).optional() }),
    async run(ctx, { page_id }) {
      const r = page_id ? ROUTE_BY_ID.get(page_id) : routeOfPath(ctx.page.path ?? "/");
      if (!r) return fail("unknown_route", "Je ne connais pas cette page.");
      const hits = r.article ? await searchKnowledge(`${r.label}`, ctx.audiences, 3) : [];
      const vars = hits.length ? await resolveVariables() : {};
      return { ok: true, data: { page: r.label, lien: r.path, aide: hits.map((h) => ({ section: h.heading, texte: fillVariables(h.text, vars) })), elements: r.anchors?.map((a) => AGENT_ANCHORS[a]) }, sources: [{ title: r.label, link: r.path }] };
    },
  }),
];

// --- Outils d'action : le modèle PROPOSE, l'utilisateur confirme (§ Q7.2) -----------------------------------

const MaterialEnum = z.enum(MATERIALS.map((m) => m.code) as [string, ...string[]]);

export const ACTION_TOOLS = [
  tool({
    name: "propose_draft_lot",
    description: "Prépare un BROUILLON de lot (jamais publié) que l'utilisateur confirme ; photos, quantités et déclarations seront à reconfirmer.",
    schema: z.object({ titre: z.string().trim().min(3).max(120), matiere: MaterialEnum, forme: z.enum(FORMS).optional(), poids_kg: z.number().positive().max(1_000_000), prix_tonne_eur: z.number().min(0).max(100_000).optional() }),
    auth: "org",
    async run(ctx, a) {
      if (!ctx.orgCanSell) return fail("forbidden", "Votre organisation n'est pas inscrite comme vendeur.");
      return proposeAction(ctx, "draft_lot", a, `Créer un brouillon « ${a.titre} » (${materialLabel(a.matiere)}, ${Math.round(a.poids_kg)} kg) — non publié`);
    },
  }),
  tool({
    name: "propose_republish",
    description: "Prépare la remise en vente d'un lot précédent de l'organisation, en BROUILLON à confirmer (chantier M).",
    schema: z.object({ lot: lotRef }),
    auth: "org",
    async run(ctx, { lot }) {
      const l = await findOwnLot(ctx, lot);
      if (!l) return fail("not_found", "Je ne trouve pas ce lot parmi ceux de votre organisation.");
      return proposeAction(ctx, "republish", { lot_id: l.id }, `Créer un brouillon à partir du lot « ${l.title} » (${l.reference}) — photos, quantité et déclarations à reconfirmer`);
    },
  }),
  tool({
    name: "propose_alert",
    description: "Prépare une alerte acheteur (matière, forme, rayon, poids, prix maximum).",
    schema: z.object({ matiere: MaterialEnum, forme: z.enum(FORMS).optional(), rayon_km: z.number().int().min(5).max(500).default(50), min_kg: z.number().positive().optional(), max_prix_tonne_eur: z.number().positive().optional(), frequence: z.enum(["immediate", "daily"]).default("immediate") }),
    auth: "org",
    async run(ctx, a) {
      if (!ctx.orgCanBuy) return fail("forbidden", "Votre organisation n'est pas inscrite comme acheteur.");
      return proposeAction(ctx, "alert", a, `Créer une alerte ${materialLabel(a.matiere)}${a.forme ? ` (${a.forme})` : ""} dans un rayon de ${a.rayon_km} km${a.max_prix_tonne_eur ? `, ${a.max_prix_tonne_eur} €/t maximum` : ""}`);
    },
  }),
  tool({
    name: "propose_need",
    description: "Prépare un besoin d'approvisionnement (matière, quantité, rythme). Réservé aux formules avec prévisions.",
    schema: z.object({ nom: z.string().trim().min(2).max(80), matiere: MaterialEnum, quantite_kg: z.number().positive().max(10_000_000), periode_semaines: z.number().int().min(1).max(52).default(4) }),
    auth: "org",
    async run(ctx, a) {
      if (!ctx.ent?.canForecast) return FORECAST_LOCKED();
      return proposeAction(ctx, "need", a, `Créer le besoin « ${a.nom} » : ${Math.round(a.quantite_kg)} kg de ${materialLabel(a.matiere)} toutes les ${a.periode_semaines} semaines`);
    },
  }),
  tool({
    name: "propose_follow_source",
    description: "Prépare le suivi d'une source régulière (notification à chaque nouveau lot). L'identifiant vient de la page ouverte.",
    schema: z.object({ source: z.string().uuid().optional() }),
    auth: "org",
    async run(ctx, { source }) {
      const id = source ?? ctx.page.flowId;
      if (!id) return fail("missing", "Ouvrez la page de la source à suivre, puis redemandez-moi.");
      const s = await buyerSource(id, ctx.orgId!);
      if (!s) return fail("not_found", "Source introuvable.");
      return proposeAction(ctx, "follow_source", { flow_id: id }, `Suivre la source « ${s.label} » : notification à chaque nouveau lot`);
    },
  }),
  tool({
    name: "propose_notification_setting",
    description: "Prépare un réglage de notification : conseils de Chuti (activés ou non), fréquence de toutes les alertes (immediate ou daily).",
    schema: z.object({ reglage: z.enum(["conseils_chuti", "frequence_alertes"]), valeur: z.enum(["on", "off", "immediate", "daily"]) }),
    auth: "user",
    async run(ctx, a) {
      if (a.reglage === "conseils_chuti" && !["on", "off"].includes(a.valeur)) return fail("invalid", "Valeur attendue : on ou off.");
      if (a.reglage === "frequence_alertes" && !["immediate", "daily"].includes(a.valeur)) return fail("invalid", "Valeur attendue : immediate ou daily.");
      if (a.reglage === "frequence_alertes" && !ctx.orgId) return LOGIN();
      const label = a.reglage === "conseils_chuti" ? `${a.valeur === "on" ? "Activer" : "Désactiver"} les conseils de Chuti` : `Alertes : ${a.valeur === "daily" ? "une fois par jour" : "immédiatement"}`;
      return proposeAction(ctx, "notification_setting", a, label);
    },
  }),
  tool({
    name: "propose_support_ticket",
    description: "Prépare un message à l'équipe (support humain) avec un résumé ; l'utilisateur relit et confirme l'envoi.",
    schema: z.object({ resume: z.string().trim().min(5).max(1000) }),
    auth: "user",
    async run(ctx, { resume }) {
      return proposeAction(ctx, "support_ticket", { resume, page: ctx.page.path ?? null }, `Envoyer ce message à l'équipe La Bonne Chute : « ${resume.slice(0, 160)}${resume.length > 160 ? "…" : ""} »`);
    },
  }),
];

export const ALL_TOOLS = [...READ_TOOLS, ...ACTION_TOOLS] as ToolDef<z.ZodType>[];
export const TOOL_BY_NAME = new Map(ALL_TOOLS.map((t) => [t.name, t]));

/** Sur l'admin, Chuti est limité à l'aide (§ Q2) : aucune donnée d'organisation, aucune action. */
const ADMIN_PAGE_TOOLS = new Set(["search_knowledge", "get_pricing", "get_feature_status", "get_glossary", "navigate_to", "get_page_help", "break_even_volume", "simulate_fees"]);
const allowedOnPage = (ctx: AgentCtx, name: string) => !ctx.page.path?.startsWith("/admin") || ADMIN_PAGE_TOOLS.has(name);

/** Exécute un outil avec validation Zod et autorisation (session). Jamais d'exception vers le modèle. */
export async function runTool(ctx: AgentCtx, name: string, rawArgs: unknown): Promise<ToolResult> {
  const t = TOOL_BY_NAME.get(name);
  if (!t || !allowedOnPage(ctx, name)) return fail("unknown_tool", "Outil indisponible ici.");
  if (t.auth && !ctx.userId) return LOGIN();
  if (t.auth === "org" && !ctx.orgId) return fail("no_org", "Aucune organisation active.");
  const parsed = t.schema.safeParse(rawArgs ?? {});
  if (!parsed.success) return fail("invalid_args", "Paramètres invalides.");
  try {
    return await t.run(ctx, parsed.data);
  } catch (e) {
    if (e instanceof Error && /prévisions|Connecté/i.test(e.message)) return FORECAST_LOCKED();
    return fail("tool_error", "Je n'ai pas pu lire cette information pour le moment.");
  }
}

/** Déclarations de fonctions pour le fournisseur d'IA (schéma JSON dérivé du schéma Zod). */
export function toolDeclarations(ctx: AgentCtx) {
  return ALL_TOOLS.filter((t) => (!t.auth || ctx.userId) && allowedOnPage(ctx, t.name)).map((t) => {
    const js = z.toJSONSchema(t.schema, { target: "draft-2020-12", unrepresentable: "any" }) as Record<string, unknown>;
    delete js.$schema;
    return { name: t.name, description: t.description, parametersJsonSchema: js };
  });
}
