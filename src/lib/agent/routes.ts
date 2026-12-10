/**
 * Routes et ancres d'interface DÉCLARÉES pour l'assistant (complément n° 5, § Q3 niveau 2 et § Q7.1).
 * L'agent ne manipule que ces identifiants : jamais d'URL libre ni de sélecteur CSS libre.
 * Source de `knowledge/generated/routes.md` (npm run kb:build).
 */
export type RouteAudience = "public" | "user" | "admin";

export interface AgentRoute {
  id: string;
  path: string;
  label: string;
  audience: RouteAudience;
  /** Article de la base de connaissances qui documente la page. */
  article?: string;
  /** Ancres `data-agent-anchor` présentes sur la page. */
  anchors?: string[];
}

export const AGENT_ROUTES: AgentRoute[] = [
  { id: "accueil", path: "/", label: "Accueil", audience: "public", article: "presentation" },
  { id: "comment-ca-marche", path: "/comment-ca-marche", label: "Comment ça marche", audience: "public", article: "presentation" },
  { id: "tarifs", path: "/tarifs", label: "Tarifs", audience: "public", article: "formules-frais" },
  { id: "catalogue-public", path: "/catalogue", label: "Catalogue", audience: "public", article: "parcours-acheteur" },
  { id: "aide", path: "/aide", label: "Aide", audience: "public", article: "aide-erreurs" },
  { id: "glossaire", path: "/aide/glossaire", label: "Glossaire", audience: "public", article: "glossaire" },
  { id: "tutoriels", path: "/aide/tutoriels", label: "Tutoriels dessinés", audience: "public", article: "parcours-vendeur" },
  { id: "aide-radar", path: "/aide/radar", label: "Aide sur les prévisions", audience: "public", article: "flux-previsions" },
  { id: "aide-chuti", path: "/aide/chuti", label: "Vos données et Chuti", audience: "public", article: "chuti" },
  { id: "connecteur-erp", path: "/connecteur-erp", label: "Connecteur ERP", audience: "public", article: "erp-api" },
  { id: "securite", path: "/securite", label: "Sécurité", audience: "public", article: "paiement-securite" },
  { id: "methodologie", path: "/legal/methodologie", label: "Méthode de calcul de l'impact", audience: "public", article: "documents-registre" },
  { id: "cgu", path: "/legal/cgu", label: "Conditions générales", audience: "public", article: "regles-limites" },
  { id: "api-docs", path: "/api/docs", label: "Documentation de l'API", audience: "public", article: "erp-api" },
  { id: "inscription", path: "/inscription", label: "Créer un compte", audience: "public", article: "presentation" },
  { id: "connexion", path: "/connexion", label: "Se connecter", audience: "public" },
  { id: "tableau-de-bord", path: "/app", label: "Tableau de bord", audience: "user" },
  { id: "declarer", path: "/app/vendre/declarer", label: "Déclarer des chutes", audience: "user", article: "parcours-vendeur", anchors: ["declarer-photo", "declarer-modes"] },
  { id: "import", path: "/app/vendre/import", label: "Import Excel / CSV", audience: "user", article: "aide-erreurs" },
  { id: "mes-lots", path: "/app/vendre/lots", label: "Mes lots", audience: "user", article: "remise-en-vente" },
  { id: "mes-ventes", path: "/app/vendre/ventes", label: "Mes ventes", audience: "user", article: "paiement-securite" },
  { id: "mes-flux", path: "/app/vendre/flux", label: "Mes sources régulières", audience: "user", article: "flux-previsions" },
  { id: "qr-atelier", path: "/app/vendre/qr", label: "QR code d'atelier", audience: "user", article: "parcours-vendeur" },
  { id: "integrations", path: "/app/vendre/integrations", label: "API et intégrations", audience: "user", article: "erp-api" },
  { id: "catalogue", path: "/app/acheter/catalogue", label: "Catalogue (acheteur)", audience: "user", article: "parcours-acheteur" },
  { id: "alertes", path: "/app/acheter/alertes", label: "Mes alertes", audience: "user", article: "parcours-acheteur" },
  { id: "besoins", path: "/app/acheter/besoins", label: "Mes besoins", audience: "user", article: "flux-previsions" },
  { id: "approvisionnement", path: "/app/acheter/approvisionnement", label: "Approvisionnement", audience: "user", article: "verdict-approvisionnement", anchors: ["appro-verdict"] },
  { id: "mes-achats", path: "/app/acheter/achats", label: "Mes achats", audience: "user", article: "paiement-securite" },
  { id: "favoris", path: "/app/acheter/favoris", label: "Favoris", audience: "user", article: "parcours-acheteur" },
  { id: "documents", path: "/app/documents", label: "Documents", audience: "user", article: "documents-registre" },
  { id: "impact", path: "/app/impact", label: "Impact", audience: "user", article: "documents-registre" },
  { id: "messages", path: "/app/messages", label: "Messages", audience: "user" },
  { id: "notifications", path: "/app/notifications", label: "Notifications", audience: "user" },
  { id: "abonnement", path: "/app/abonnement", label: "Abonnement", audience: "user", article: "formules-frais" },
  { id: "compte", path: "/app/compte", label: "Mon compte", audience: "user", article: "chuti" },
  { id: "admin-agent", path: "/admin/agent", label: "Admin — Agent IA", audience: "admin" },
];

export const ROUTE_BY_ID = new Map(AGENT_ROUTES.map((r) => [r.id, r]));

/** Ancres d'interface déclarées (data-agent-anchor) et leur libellé. */
export const AGENT_ANCHORS: Record<string, string> = {
  "chuti-bouton": "Le bouton de l'assistant",
  "nav-principale": "Le menu principal",
  "declarer-photo": "Le bouton pour ajouter des photos",
  "declarer-modes": "Le choix de la porte d'entrée (photo, Excel, API)",
  "appro-verdict": "Le verdict d'approvisionnement",
};

/** Route déclarée correspondant à un chemin (pour le contexte de page). */
export function routeOfPath(pathname: string): AgentRoute | null {
  let best: AgentRoute | null = null;
  for (const r of AGENT_ROUTES) {
    if (pathname === r.path || (r.path !== "/" && pathname.startsWith(r.path + "/"))) {
      if (!best || r.path.length > best.path.length) best = r;
    }
  }
  return best;
}
