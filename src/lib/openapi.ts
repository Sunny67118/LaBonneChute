import { LEVEL_LABELS, PROVENANCE_CODES, defsFor, type FieldDef } from "./specs";

const FAMILIES = ["acier", "aluminium", "inox", "cuivre_laiton", "bois", "plastique", "autre"];
const bound = (unit?: string | null) => ({ type: "object", properties: { min: { type: ["number", "null"] }, max: { type: ["number", "null"] } }, description: unit ? `Plage en ${unit}` : "Plage min / max" });

/** Schéma JSON d'un champ de fiche, généré depuis sa définition (même source que le formulaire et l'import Excel). */
function fieldSchema(d: FieldDef): Record<string, unknown> {
  const desc = `${d.label_fr} — ${LEVEL_LABELS[d.level]}${d.unit ? ` (${d.unit})` : ""}${d.help_fr ? `. ${d.help_fr}` : ""}`;
  const v = d.validation ?? {};
  const enumOf = d.options.length ? { enum: d.options.map((o) => o.value) } : {};
  switch (d.type) {
    case "number":
      return { type: "number", description: desc, ...(v.min != null ? { minimum: v.min } : {}), ...(v.max != null ? { maximum: v.max } : {}) };
    case "percent":
      return { type: "number", minimum: 0, maximum: 100, description: desc };
    case "range":
      return { ...bound(d.unit), description: desc };
    case "enum":
      return { type: "string", ...enumOf, description: desc };
    case "multi":
      return { type: "array", items: { type: "string", ...enumOf }, description: desc };
    case "boolean":
      return { type: "boolean", description: desc };
    case "date":
      return { type: "string", format: "date", description: desc };
    case "composition":
      return { type: "object", additionalProperties: bound("%"), description: `${desc}. Clés = symboles chimiques (ex. Cr), valeurs en % massique.`, example: { C: { max: 0.17 }, Mn: { max: 1.4 } } };
    default:
      return { type: "string", description: desc, ...(v.maxLength ? { maxLength: v.maxLength } : {}) };
  }
}

/** Spécification OpenAPI 3.1 de l'API publique La Bonne Chute (formule Connecté). `defs` : définitions de fiche (base). */
export function openapiSpec(baseUrl: string, defs: FieldDef[] = []) {
  const specSchemas = Object.fromEntries(
    defs.length
      ? FAMILIES.map((f) => {
          const fd = defsFor(defs, f);
          return [`Specs_${f}`, { type: "object", additionalProperties: false, description: `Fiche technique, famille « ${f} ». Les champs « required » sont exigés pour publier (sinon erreur invalid_specs, ou publish: false pour un brouillon).`, required: fd.filter((d) => d.level === "required").map((d) => d.key), properties: Object.fromEntries(fd.map((d) => [d.key, fieldSchema(d)])) }];
        })
      : [],
  );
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
      specs: { type: "object", description: "Fiche technique (voir les schémas Specs_<matière>)." },
      spec_provenance: { type: "object", additionalProperties: { type: "string", enum: PROVENANCE_CODES } },
      spec_version: { type: ["integer", "null"] },
      completeness: { type: ["integer", "null"], minimum: 0, maximum: 100, description: "Complétude de la fiche (%)" },
      spec_label: { type: ["string", "null"], enum: ["base", "complete", "certifiee", null] },
      source_lot_id: { type: ["string", "null"], format: "uuid", description: "Lot d'origine (remise en vente)" },
      available_from: { type: ["string", "null"], format: "date-time", description: "Dépôt programmé : non achetable avant cette date" },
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
      specs: { type: "object", description: "Fiche technique : schéma selon la matière (Specs_acier, Specs_bois…). Valeurs validées comme dans le formulaire ; clés inconnues ignorées.", example: { nuance: "S235JR", epaisseur: { min: 2, max: 3 }, certificat_disponible: "non" } },
      spec_provenance: { type: "object", description: "Origine de chaque valeur sensible. « certificat » est ramené à « declare » tant qu'aucun certificat confirmé n'est joint.", additionalProperties: { type: "string", enum: PROVENANCE_CODES } },
      non_dangerous: { type: "boolean", description: "Déclaration de non-dangerosité, obligatoire pour publier." },
      hazard_answers: { type: "object", additionalProperties: { type: "boolean" }, description: "Réponses aux questions de dangerosité (code → true/false). Une réponse true bloque la publication." },
    },
  };
  const Error = {
    type: "object",
    properties: {
      error: {
        type: "object",
        properties: {
          code: { type: "string", enum: ["unauthorized", "forbidden", "rate_limited", "invalid_request", "invalid_specs"] },
          message: { type: "string" },
          fields: { type: "array", items: { type: "object", properties: { key: { type: "string", example: "specs.nuance" }, message: { type: "string" } } } },
        },
      },
    },
  };
  return {
    openapi: "3.1.0",
    info: {
      title: "API La Bonne Chute",
      version: "1.3.0",
      description:
        "API REST pour déclarer vos chutes depuis votre ERP/MES (formule Connecté). Authentification : `Authorization: Bearer <clé API>` (Paramètres → API & webhooks). Limite : 300 requêtes/minute. Montants en centimes d'euro, poids en kg.\n\nWebhooks sortants : `lot.sold`, `payment.released`, signés par l'en-tête `X-LBC-Signature: t=<unix>,v1=<hex>` où v1 = HMAC-SHA256(secret, `${t}.${corps}`).",
    },
    servers: [{ url: `${baseUrl}/api/v1` }],
    components: { securitySchemes: { bearer: { type: "http", scheme: "bearer" } }, schemas: { Lot, LotInput, Error, ...specSchemas } },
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
      "/lots/{id}/duplicate": {
        post: {
          summary: "Dupliquer un lot en brouillon (remise en vente à confirmer)",
          description: "Crée un brouillon à partir d'un lot de votre organisation : fiche technique reprise (numéros de lot/coulée et date de mesure d'humidité vidés), photos et documents proposés mais non confirmés, poids réel jamais copié. Rien n'est publié.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: { content: { "application/json": { schema: { type: "object", additionalProperties: false, properties: { overrides: { type: "object", properties: { estimated_weight_kg: { type: "number" }, price_per_t_eur: { type: "number" }, description: { type: "string" }, external_ref: { type: "string" }, specs: { type: "object" } } }, available_from: { type: "string", format: "date" } } } } } },
          responses: { "201": { description: "Brouillon créé, avec pending_checks (photos, quantity, price, documents)" }, "400": { description: "Erreur de validation" }, "404": { description: "Introuvable" }, "429": { description: "Trop de duplications" } },
        },
      },
      "/lots/{id}/republish": {
        post: {
          summary: "Remettre en vente et publier en un appel",
          description: "Chaque point normalement confirmé à l'écran est fourni explicitement : quantité, photos (garder ou nouvelles URL), documents, déclaration de non-dangerosité et engagement de disponibilité. Un lot programmé (available_from) est visible mais non achetable avant la date.",
          parameters: [{ name: "id", in: "path", required: true, schema: { type: "string", format: "uuid" } }],
          requestBody: {
            required: true,
            content: {
              "application/json": {
                schema: {
                  type: "object",
                  additionalProperties: false,
                  required: ["estimated_weight_kg", "photos", "non_dangerous", "available_confirmed"],
                  properties: {
                    estimated_weight_kg: { type: "number" },
                    price_per_t_eur: { type: "number", description: "Défaut : prix du lot d'origine" },
                    photos: { oneOf: [{ type: "string", enum: ["keep"] }, { type: "array", items: { type: "string", format: "uri" }, minItems: 1, maxItems: 8 }] },
                    documents: { type: "string", enum: ["keep", "drop"], default: "drop", description: "keep : vous attestez que les documents valent pour ce nouveau lot" },
                    non_dangerous: { type: "boolean", enum: [true] },
                    hazard_answers: { type: "object", additionalProperties: { type: "boolean" } },
                    available_confirmed: { type: "boolean", enum: [true] },
                    available_from: { type: "string", format: "date" },
                    specs: { type: "object" },
                  },
                },
              },
            },
          },
          responses: { "201": { description: "Lot publié" }, "400": { description: "Erreur de validation (fiche, photos, déclaration)" }, "404": { description: "Introuvable" }, "429": { description: "Trop de remises en vente" } },
        },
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
      "/flows": {
        get: {
          summary: "Lister mes sources régulières (flux) et, avec Connecté, leurs prévisions",
          description:
            "Sources régulières de l'organisation (regroupement des lots par matière, désignation et classe d'épaisseur) : fiabilité sur 100, catégorie, profil, nombre de dépôts. Avec un droit aux prévisions (formule Connecté) : fenêtre du prochain dépôt et prévision hebdomadaire sur 12 semaines (cas prudent P10, probable P50, favorable P90, en kg). Sans ce droit, `forecast` vaut null ; `?forecast=1` renvoie alors 403 `forecast_not_in_plan`. Prévisions informatives ; les flux `demo: true` sont des données de démonstration.",
          parameters: [{ name: "forecast", in: "query", required: false, schema: { type: "string", enum: ["1"] }, description: "Exiger les prévisions (403 si la formule ne les inclut pas)" }],
          responses: { "200": { description: "Liste des flux" }, "401": { description: "Clé invalide" }, "403": { description: "forecast_not_in_plan : prévisions incluses dans Connecté" } },
        },
      },
    },
  };
}
