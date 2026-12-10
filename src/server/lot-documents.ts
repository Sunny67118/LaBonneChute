import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { getDb, type Queryable } from "./db";
import { deleteFiles, putFile, signedUrl } from "./storage";
import { sniffImage } from "./images";
import { audit } from "./notify";
import { recomputeLotSpecs } from "./specs";
import { runVisionTask } from "./ai";
import { UserError } from "@/lib/errors";

/** Documents joints à un lot (K5) : PDF ou image, contenu vérifié, stockage privé, URL signées courtes. */
export const DOC_KINDS = [
  { code: "certificat_3_1", label: "Certificat matière 3.1 (EN 10204)" },
  { code: "rapport_analyse", label: "Rapport d'analyse" },
  { code: "fiche_technique", label: "Fiche technique" },
  { code: "fds", label: "Fiche de données de sécurité (FDS)" },
  { code: "certificat_conformite", label: "Certificat de conformité" },
  { code: "photo_marquage", label: "Photo du marquage des pièces" },
  { code: "autre", label: "Autre document" },
] as const;
export type DocKind = (typeof DOC_KINDS)[number]["code"];
export const docKindLabel = (k: string) => DOC_KINDS.find((d) => d.code === k)?.label ?? k;

/** Limite sous celle des fonctions serverless (4,5 Mo par requête sur Vercel). */
export const MAX_DOC_BYTES = 4 * 1024 * 1024;
export const MAX_DOCS_PER_LOT = 10;

/** Contenu actif interdit dans un PDF (scripts, lancement d'applications, fichiers embarqués, formulaires XFA). */
const PDF_ACTIVE = /\/(JavaScript|JS|Launch|EmbeddedFiles?|RichMedia|XFA|SubmitForm|ImportData)\b/;

export async function sanitizeDocument(buf: Buffer, filename: string): Promise<{ buf: Buffer; mime: string; ext: string; name: string }> {
  if (buf.length === 0) throw new UserError("Fichier vide.");
  if (buf.length > MAX_DOC_BYTES) throw new UserError("Document trop lourd (4 Mo maximum).");
  const name = filename.replace(/[^\p{L}\p{N}._ -]/gu, "_").slice(0, 120) || "document";
  if (buf.subarray(0, 5).toString("latin1") === "%PDF-") {
    if (PDF_ACTIVE.test(buf.toString("latin1"))) throw new UserError("PDF refusé : il contient du contenu actif (script, fichier embarqué ou formulaire). Exportez-le à nouveau en PDF simple.");
    return { buf, mime: "application/pdf", ext: "pdf", name };
  }
  const img = sniffImage(buf);
  if (!img || img === "image/heic") throw new UserError("Format refusé : PDF, JPEG, PNG ou WebP uniquement (vérifié sur le contenu du fichier).");
  // Ré-encodage : supprime toutes les métadonnées (EXIF, GPS) et tout contenu caché.
  const clean = await sharp(buf, { limitInputPixels: 50_000_000 }).rotate().resize({ width: 2400, height: 2400, fit: "inside", withoutEnlargement: true }).jpeg({ quality: 85 }).toBuffer();
  return { buf: clean, mime: "image/jpeg", ext: "jpg", name: name.replace(/\.[a-z0-9]+$/i, "") + ".jpg" };
}

async function ownLot(lotId: string, orgId: string, q: Queryable) {
  const lot = await q.one<{ id: string; status: string }>("select id, status from lots where id = $1 and seller_org_id = $2", [lotId, orgId]);
  if (!lot) throw new UserError("Lot introuvable.");
  return lot;
}

export async function addLotDocument(
  orgId: string,
  userId: string | null,
  lotId: string,
  file: { buf: Buffer; filename: string },
  meta: { kind: DocKind; justifies: string[] },
  q?: Queryable,
) {
  const db = q ?? (await getDb());
  await ownLot(lotId, orgId, db);
  const n = await db.one<{ n: number }>("select count(*)::int as n from lot_documents where lot_id = $1", [lotId]);
  if ((n?.n ?? 0) >= MAX_DOCS_PER_LOT) throw new UserError(`${MAX_DOCS_PER_LOT} documents au maximum par lot.`);
  const clean = await sanitizeDocument(file.buf, file.filename);
  const key = await putFile(`docs/${orgId}`, clean.buf, clean.ext, clean.mime, db);
  const row = await db.one<{ id: string }>(
    `insert into lot_documents(lot_id, organization_id, kind, storage_path, filename, mime, size_bytes, justifies, confirmed, created_by)
     values ($1,$2,$3,$4,$5,$6,$7,$8,true,$9) returning id`,
    [lotId, orgId, meta.kind, key, clean.name, clean.mime, clean.buf.length, meta.justifies.slice(0, 30), userId],
  );
  await audit("lot.document_add", { userId, orgId, targetType: "lot", targetId: lotId, details: { kind: meta.kind } , q: db });
  await recomputeLotSpecs(lotId, db, userId);
  return row!;
}

/** Confirme qu'un document repris d'un lot précédent est valable pour CE lot (il devient visible des acheteurs). */
export async function confirmLotDocument(orgId: string, userId: string | null, docId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const d = await db.one<{ lot_id: string }>("update lot_documents set confirmed = true where id = $1 and organization_id = $2 returning lot_id", [docId, orgId]);
  if (!d) throw new UserError("Document introuvable.");
  await audit("lot.document_confirm", { userId, orgId, targetType: "lot", targetId: d.lot_id, q: db });
  await recomputeLotSpecs(d.lot_id, db, userId);
}

export async function deleteLotDocument(orgId: string, userId: string | null, docId: string, q?: Queryable) {
  const db = q ?? (await getDb());
  const d = await db.one<{ lot_id: string; storage_path: string }>("delete from lot_documents where id = $1 and organization_id = $2 returning lot_id, storage_path", [docId, orgId]);
  if (!d) throw new UserError("Document introuvable.");
  // Fichier partagé avec un autre lot (copie logique lors d'une remise en vente) : on ne le supprime pas.
  const still = await db.one("select 1 from lot_documents where storage_path = $1", [d.storage_path]);
  if (!still) await deleteFiles([d.storage_path], db).catch(() => undefined);
  await audit("lot.document_delete", { userId, orgId, targetType: "lot", targetId: d.lot_id, q: db });
  await recomputeLotSpecs(d.lot_id, db, userId);
}

export interface DocView {
  id: string;
  kind: string;
  label: string;
  filename: string;
  mime: string;
  confirmed: boolean;
  demo: boolean;
  justifies: string[];
  url: string | null;
}

/**
 * Documents d'un lot. Pour un acheteur : seulement les documents confirmés, et une URL signée courte (10 min)
 * uniquement s'il est connecté. Le vendeur voit tout (y compris les documents à confirmer).
 */
export async function listLotDocuments(lotId: string, viewer: { isOwner: boolean; loggedIn: boolean }, q?: Queryable): Promise<DocView[]> {
  const db = q ?? (await getDb());
  const rows = await db.query<{ id: string; kind: string; filename: string; mime: string; confirmed: boolean; demo: boolean; justifies: string[]; storage_path: string }>(
    `select id, kind, filename, mime, confirmed, demo, justifies, storage_path from lot_documents where lot_id = $1 ${viewer.isOwner ? "" : "and confirmed"} order by created_at`,
    [lotId],
  );
  return rows.map((r) => ({
    id: r.id,
    kind: r.kind,
    label: docKindLabel(r.kind),
    filename: r.filename,
    mime: r.mime,
    confirmed: r.confirmed,
    demo: r.demo,
    justifies: r.justifies,
    url: viewer.loggedIn ? signedUrl(r.storage_path, 600) : null,
  }));
}

// ---------------------------------------------------------------------------------------------
// Lecture assistée d'un certificat ou d'un marquage (image) : PROPOSITIONS « estimé par l'IA — à confirmer ».
// ---------------------------------------------------------------------------------------------
const EXTRACT_SCHEMA = {
  type: "object",
  properties: {
    nuance: { type: ["string", "null"], description: "Désignation / nuance lue sur le document, telle qu'écrite" },
    norme: { type: ["string", "null"] },
    numero_coulee: { type: ["string", "null"] },
    composition: {
      type: "array",
      items: { type: "object", properties: { element: { type: "string" }, valeur: { type: ["number", "null"] } }, required: ["element", "valeur"] },
    },
    limite_elastique_mpa: { type: ["number", "null"] },
    resistance_traction_mpa: { type: ["number", "null"] },
    allongement_pct: { type: ["number", "null"] },
    avertissements: { type: "array", items: { type: "string" } },
  },
  required: ["nuance", "norme", "numero_coulee", "composition", "limite_elastique_mpa", "resistance_traction_mpa", "allongement_pct", "avertissements"],
};
const ExtractSchema = z.object({
  nuance: z.string().max(80).nullable(),
  norme: z.string().max(80).nullable(),
  numero_coulee: z.string().max(80).nullable(),
  composition: z.array(z.object({ element: z.string().regex(/^[A-Z][a-z]?$/), valeur: z.number().min(0).max(100).nullable() })).max(30),
  limite_elastique_mpa: z.number().min(0).max(3000).nullable(),
  resistance_traction_mpa: z.number().min(0).max(3500).nullable(),
  allongement_pct: z.number().min(0).max(100).nullable(),
  avertissements: z.array(z.string().max(200)).max(10),
});
export type ExtractProposal = z.infer<typeof ExtractSchema>;

const EXTRACT_SYSTEM = `Tu lis une photo de certificat matière (ex. certificat 3.1 selon EN 10204) ou de marquage de pièces métalliques.
Règles absolues : recopie UNIQUEMENT ce qui est lisible sur l'image. N'invente jamais une valeur, ne complète jamais avec des valeurs normatives
ou typiques. Valeur illisible ou absente : null. Teneurs en % massique telles qu'imprimées. Signale toute ambiguïté dans « avertissements ».`;

export async function extractFromDocument(orgId: string, userId: string | null, docId: string, q?: Queryable): Promise<{ proposal: ExtractProposal | null; notice: string | null }> {
  const db = q ?? (await getDb());
  const d = await db.one<{ storage_path: string; mime: string }>("select storage_path, mime from lot_documents where id = $1 and organization_id = $2", [docId, orgId]);
  if (!d) throw new UserError("Document introuvable.");
  if (d.mime !== "image/jpeg") return { proposal: null, notice: "La lecture automatique fonctionne sur une photo du certificat ou du marquage (JPEG, PNG, WebP). Pour un PDF, saisissez les valeurs." };
  const { getFile } = await import("./storage");
  const buf = await getFile(d.storage_path);
  const res = await runVisionTask([{ data: buf, mediaType: "image/jpeg" }], { system: EXTRACT_SYSTEM, schema: EXTRACT_SCHEMA, text: "Lis ce document et renvoie le JSON demandé." }, { orgId, userId });
  if (res.raw == null) return { proposal: null, notice: "notice" in res ? res.notice : null };
  const parsed = ExtractSchema.safeParse(res.raw);
  if (!parsed.success) return { proposal: null, notice: "Lecture automatique incomplète : saisissez les valeurs à la main." };
  return { proposal: parsed.data, notice: null };
}
