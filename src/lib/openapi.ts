/** Spécification OpenAPI 3.1 de l'API publique La Bonne Chute (formule Connecté). */
export function openapiSpec(baseUrl: string) {
  const Lot = {
    type: "object",
    properties: {
      id: { type: "string", format: "uuid" },
      reference: { type: "string", example: "LOT-2612-7KQ3P" },
      external_ref: { type: ["string", "null"], description: "Votre référence ERP" },
      title: { type: "string" },
      material: { type: "string", enum: ["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre"] },
      form: { type: ["string", "null"] },
      grade: { type: ["string", "null"] },
      condition: { type: "string", enum: ["neuf_non_utilise", "chute_propre", "legerement_oxyde", "souille"] },
      estimated_weight_kg: { type: "number" },
      actual_weight_kg: { type: ["number", "null"] },
      price_per_t_cents: { type: "integer" },
      total_price_cents: { type: "integer" },
      status: { type: "string", enum: ["brouillon", "publie", "reserve", "paye", "a_retirer", "livre", "receptionne", "cloture", "expire", "annule", "litige"] },
      legal_qualification: { type: "string", enum: ["a_confirmer", "dechet", "sous_produit"] },
      source: { type: "string" },
      published_at: { type: ["string", "null"], format: "date-time" },
      created_at: { type: "string", format: "date-time" },
    },
  };
  const LotInput = {
    type: "object",
    required: ["material", "estimated_weight_kg", "photo_urls"],
    properties: {
      material: Lot.properties.material,
      form: { type: "string", example: "profilé" },
      grade: { type: "string", example: "S235" },
      condition: Lot.properties.condition,
      estimated_weight_kg: { type: "number", example: 1200 },
      price_per_t_eur: { type: "number", description: "Facultatif : à défaut, prix suggéré (50 % du neuf).", example: 420 },
      dimensions: { type: "string" },
      packaging: { type: "string" },
      description: { type: "string" },
      external_ref: { type: "string", example: "ART-4521" },
      photo_urls: {
        type: "array",
        minItems: 1,
        maxItems: 8,
        items: { type: "string", format: "uri" },
        description: "1 à 8 URL HTTPS publiques (JPEG, PNG, WebP, HEIC ; 10 Mo max chacune). Les photos sont téléchargées, ré-encodées et leurs métadonnées supprimées ; aucune redirection n'est suivie.",
        example: ["https://exemple.fr/photos/benne-12.jpg"],
      },
      legal_qualification: Lot.properties.legal_qualification,
      publish: { type: "boolean", default: true },
    },
  };
  const Error = { type: "object", properties: { error: { type: "object", properties: { code: { type: "string" }, message: { type: "string" } } } } };
  return {
    openapi: "3.1.0",
    info: {
      title: "API La Bonne Chute",
      version: "1.0.0",
      description:
        "API REST pour déclarer vos chutes depuis votre ERP/MES (formule Connecté). Authentification : `Authorization: Bearer <clé API>` (Paramètres → API & webhooks). Limite : 300 requêtes/minute. Montants en centimes d'euro, poids en kg.\n\nWebhooks sortants : `lot.sold`, `payment.released`, signés par l'en-tête `X-LBC-Signature: t=<unix>,v1=<hex>` où v1 = HMAC-SHA256(secret, `${t}.${corps}`).",
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: { Lot, LotInput, Error } },
    security: [{ bearer: [] }],
    paths: {
      "/lots": {
        get: {
          summary: "Lister mes lots",
          parameters: [
            { name: "status", in: "query", schema: { type: "string" } },
            { name: "limit", in: "query", schema: { type: "integer", default: 50, maximum: 100 } },
            { name: "offset", in: "query", schema: { type: "integer", default: 0 } },
          ],
          responses: { "200": { description: "Liste", content: { "application/json": { schema: { type: "object", properties: { data: { type: "array", items: { $ref: "#/components/schemas/Lot" } } } } } } } },
        },
        post: {
          summary: "Créer (et publier) un lot",
          requestBody: { required: true, content: { "application/json": { schema: { $ref: "#/components/schemas/LotInput" } } } },
          responses: { "201": { description: "Lot créé", content: { "application/json": { schema: { type: "object", properties: { data: { $ref: "#/components/schemas/Lot" } } } } } }, "400": { description: "Erreur de validation", content: { "application/json": { schema: { $ref: "#/components/schemas/Error" } } } }, "401": { description: "Clé invalide" } },
        },
      },
      "/lots/{id}": {
        get: { summary: "Détail d'un lot", parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }], responses: { "200": { description: "Lot" }, "404": { description: "Introuvable" } } },
      },
      "/lots/batch": {
        post: {
          summary: "Connecteur générique : pousser plusieurs lots (JSON ou CSV)",
          parameters: [{ name: "mode", in: "query", schema: { type: "string", enum: ["valid_only", "all_or_nothing"], default: "valid_only" } }],
          requestBody: {
            content: {
              "application/json": { schema: { type: "object", properties: { lots: { type: "array", items: { type: "object", description: "Colonnes du modèle : matiere, forme, nuance, etat, poids_kg, prix_eur_t, dimensions, conditionnement, description, reference_externe, qualification" } } } } },
              "text/csv": { schema: { type: "string" } },
            },
          },
          responses: { "201": { description: "Import effectué (au moins un lot)" }, "422": { description: "Aucune ligne importée" } },
        },
      },
      "/transactions": { get: { summary: "Lister mes ventes", responses: { "200": { description: "Liste" } } } },
    },
  };
}
