import "server-only";
import { getDb, type Queryable } from "./db";
import { MAX_PHOTO_BYTES, PHOTO_FORMATS, PHOTO_WIDTHS, PhotoError, processPhoto, type PhotoHints } from "./images";
import { deleteFiles, getFile, newKeyBase, putFileAt, signedUrl } from "./storage";
import { assertPublicWebhookUrl } from "./net-guard";
import { audit } from "./notify";

/** Règles produit : 1 photo minimum, 8 maximum par lot (client, serveur et API). */
export const MIN_PHOTOS = 1;
export const MAX_PHOTOS = 8;

export interface PhotoRow {
  id: string;
  lot_id: string | null;
  organization_id: string | null;
  storage_path: string;
  base_key: string | null;
  position: number;
  width: number | null;
  height: number | null;
  blur: string | null;
  content_hash: string | null;
  hints: PhotoHints | null;
  created_at: string;
}

/** Représentation envoyée au navigateur : URLs signées uniquement, jamais de clé de stockage modifiable. */
export interface PhotoView {
  id: string;
  url: string;
  srcSet: { webp: string; avif: string } | null;
  blur: string | null;
  width: number | null;
  height: number | null;
  hints: PhotoHints | null;
}

/** Sources responsive d'une photo. `storage_path` seul (anciennes photos) → une seule URL. */
export function photoSources(storagePath: string, baseKey?: string | null) {
  const base = baseKey ?? (storagePath.match(/^(.*)-800\.webp$/)?.[1] ?? null);
  if (!base) return { src: signedUrl(storagePath), srcSet: null };
  const set = (fmt: string) => PHOTO_WIDTHS.map((w) => `${signedUrl(`${base}-${w}.${fmt}`)} ${w}w`).join(", ");
  return { src: signedUrl(`${base}-800.webp`), srcSet: { webp: set("webp"), avif: set("avif") } };
}

export function toView(p: Pick<PhotoRow, "id" | "storage_path" | "base_key" | "blur" | "width" | "height" | "hints">): PhotoView {
  const s = photoSources(p.storage_path, p.base_key);
  return { id: p.id, url: s.src, srcSet: s.srcSet, blur: p.blur, width: p.width, height: p.height, hints: p.hints };
}

export const keysOf = (p: Pick<PhotoRow, "storage_path" | "base_key">) =>
  p.base_key ? PHOTO_WIDTHS.flatMap((w) => PHOTO_FORMATS.map((f) => `${p.base_key}-${w}.${f}`)) : [p.storage_path];

async function storeProcessed(orgId: string, buf: Buffer, rotate: number | undefined, q: Queryable) {
  const out = await processPhoto(buf, { rotate });
  const base = newKeyBase(`lot-photos/${orgId}`);
  for (const f of out.files) await putFileAt(`${base}-${f.suffix}`, f.buf, f.contentType, q);
  return { out, base };
}

/** Téléverse une photo « en attente » (pas encore rattachée) ou directement sur un lot de l'organisation. */
export async function uploadPhoto(orgId: string, userId: string | null, buf: Buffer, opts: { lotId?: string | null; sourceUrl?: string } = {}, q?: Queryable): Promise<PhotoRow> {
  const db = q ?? (await getDb());
  let position = 0;
  if (opts.lotId) {
    await assertOwnLot(orgId, opts.lotId, db);
    const n = await db.one<{ n: number }>("select count(*)::int as n from lot_photos where lot_id = $1", [opts.lotId]);
    if ((n?.n ?? 0) >= MAX_PHOTOS) throw new PhotoError(`${MAX_PHOTOS} photos maximum par lot.`);
    position = n?.n ?? 0;
  } else {
    const n = await db.one<{ n: number }>("select count(*)::int as n from lot_photos where organization_id = $1 and lot_id is null and created_at > now() - interval '1 day'", [orgId]);
    if ((n?.n ?? 0) >= 60) throw new PhotoError("Trop de photos en attente : publiez ou supprimez vos brouillons.");
  }
  const { out, base } = await storeProcessed(orgId, buf, 0, db);
  const row = await db.one<PhotoRow>(
    `insert into lot_photos(lot_id, organization_id, uploaded_by, storage_path, base_key, position, width, height, blur, content_hash, hints, source_url)
     values ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) returning *`,
    [opts.lotId ?? null, orgId, userId, `${base}-800.webp`, base, position, out.width, out.height, out.blur, out.hash, JSON.stringify(out.hints), opts.sourceUrl ?? null],
  );
  if (opts.lotId) await audit("lot.photo_add", { userId: userId ?? undefined, orgId, targetType: "lot", targetId: opts.lotId, q: db });
  return row!;
}

async function assertOwnLot(orgId: string, lotId: string, db: Queryable) {
  const lot = await db.one<{ status: string }>("select status from lots where id = $1 and seller_org_id = $2", [lotId, orgId]);
  if (!lot) throw new PhotoError("Lot introuvable.");
  if (!["brouillon", "publie", "expire"].includes(lot.status)) throw new PhotoError("Les photos ne sont plus modifiables à ce stade du lot.");
}

async function ownPhoto(orgId: string, id: string, db: Queryable): Promise<PhotoRow> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) throw new PhotoError("Photo introuvable.");
  const p = await db.one<PhotoRow>("select * from lot_photos where id = $1 and organization_id = $2", [id, orgId]);
  if (!p) throw new PhotoError("Photo introuvable.");
  if (p.lot_id) await assertOwnLot(orgId, p.lot_id, db);
  return p;
}

/** Rattache des photos en attente à un lot, dans l'ordre donné (la première = couverture). */
export async function attachPhotos(orgId: string, lotId: string, ids: string[], q: Queryable) {
  const unique = [...new Set(ids)];
  if (unique.length > MAX_PHOTOS) throw new PhotoError(`${MAX_PHOTOS} photos maximum par lot.`);
  for (const [i, id] of unique.entries()) {
    const r = await q.query("update lot_photos set lot_id = $1, position = $2 where id = $3 and organization_id = $4 and lot_id is null returning id", [lotId, i, id, orgId]);
    if (r.length === 0) throw new PhotoError("Une des photos est introuvable ou déjà utilisée : rechargez-la.");
  }
  return unique.length;
}

/** `confirmedOnly` : seules les photos valables pour CE lot (les photos reprises d'un lot précédent doivent être confirmées). */
export async function countLotPhotos(lotId: string, q?: Queryable, opts: { confirmedOnly?: boolean } = {}) {
  const db = q ?? (await getDb());
  return (await db.one<{ n: number }>(`select count(*)::int as n from lot_photos where lot_id = $1${opts.confirmedOnly ? " and confirmed" : ""}`, [lotId]))?.n ?? 0;
}

export async function listLotPhotos(lotId: string, q?: Queryable): Promise<PhotoRow[]> {
  const db = q ?? (await getDb());
  return db.query<PhotoRow>("select * from lot_photos where lot_id = $1 order by position, created_at", [lotId]);
}

/** Photos reprises d'un lot précédent et non confirmées : retirées (fichier effacé seulement s'il n'est plus référencé). */
export async function dropUnconfirmedPhotos(lotId: string, q: Queryable): Promise<number> {
  const rows = await q.query<Pick<PhotoRow, "storage_path" | "base_key">>("delete from lot_photos where lot_id = $1 and not confirmed returning storage_path, base_key", [lotId]);
  for (const p of rows) {
    const still = await q.one("select 1 from lot_photos where storage_path = $1", [p.storage_path]);
    if (!still) await deleteFiles(keysOf(p), q);
  }
  if (rows.length) await renumber(lotId, q);
  return rows.length;
}

/** Suppression ; sur un lot publié, la dernière photo ne peut pas être retirée. */
export async function deletePhoto(orgId: string, userId: string | null, id: string) {
  const db = await getDb();
  await db.tx(async (q) => {
    const p = await ownPhoto(orgId, id, q);
    if (p.lot_id) {
      const lot = await q.one<{ status: string }>("select status from lots where id = $1", [p.lot_id]);
      if (lot?.status !== "brouillon" && (await countLotPhotos(p.lot_id, q)) <= MIN_PHOTOS)
        throw new PhotoError("Un lot en ligne doit garder au moins une photo : ajoutez-en une autre avant de supprimer celle-ci.");
    }
    await q.query("delete from lot_photos where id = $1", [id]);
    const shared = await q.one<{ n: number }>("select count(*)::int as n from lot_photos where storage_path = $1", [p.storage_path]);
    if (!shared?.n) await deleteFiles(keysOf(p), q);
    if (p.lot_id) {
      await renumber(p.lot_id, q);
      await audit("lot.photo_delete", { userId: userId ?? undefined, orgId, targetType: "lot", targetId: p.lot_id, q });
    }
  });
}

async function renumber(lotId: string, q: Queryable) {
  const rows = await q.query<{ id: string }>("select id from lot_photos where lot_id = $1 order by position, created_at", [lotId]);
  for (const [i, r] of rows.entries()) await q.query("update lot_photos set position = $2 where id = $1", [r.id, i]);
}

/** Pivote une photo de 90° (nouvelles clés : les anciennes URL en cache ne montrent pas l'ancienne orientation). */
export async function rotatePhoto(orgId: string, id: string, degrees: number): Promise<PhotoRow> {
  if (![90, 180, 270].includes(degrees)) throw new PhotoError("Rotation invalide.");
  const db = await getDb();
  const p = await ownPhoto(orgId, id, db);
  const src = await getFile(p.base_key ? `${p.base_key}-1600.webp` : p.storage_path);
  const { out, base } = await storeProcessed(orgId, src, degrees, db);
  const row = await db.one<PhotoRow>(
    "update lot_photos set storage_path = $2, base_key = $3, width = $4, height = $5, blur = $6, content_hash = $7, hints = $8 where id = $1 returning *",
    [id, `${base}-800.webp`, base, out.width, out.height, out.blur, out.hash, JSON.stringify(out.hints)],
  );
  const shared = await db.one<{ n: number }>("select count(*)::int as n from lot_photos where storage_path = $1", [p.storage_path]);
  if (!shared?.n) await deleteFiles(keysOf(p));
  return row!;
}

/** Réordonne les photos d'un lot (la première devient la couverture). `ids` doit contenir toutes les photos du lot. */
export async function reorderPhotos(orgId: string, lotId: string, ids: string[]) {
  const db = await getDb();
  await db.tx(async (q) => {
    await assertOwnLot(orgId, lotId, q);
    const current = (await listLotPhotos(lotId, q)).map((p) => p.id);
    if (ids.length !== current.length || !ids.every((id) => current.includes(id))) throw new PhotoError("Liste de photos incomplète : rechargez la page.");
    for (const [i, id] of ids.entries()) await q.query("update lot_photos set position = $2 where id = $1 and lot_id = $3", [id, i, lotId]);
  });
}

/**
 * Import d'une photo par URL (Excel / API). Protégé contre la falsification de requêtes côté serveur :
 * HTTPS public uniquement, aucune redirection suivie, 10 Mo maximum, délai de 10 s, type vérifié sur les octets.
 */
export async function fetchPhotoFromUrl(url: string): Promise<Buffer> {
  try {
    await assertPublicWebhookUrl(url);
  } catch (e) {
    throw new PhotoError(`URL de photo refusée (${e instanceof Error ? e.message : "invalide"}) : ${url.slice(0, 120)}`);
  }
  const res = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(10_000), headers: { Accept: "image/*" } }).catch(() => null);
  if (!res || !res.ok || !res.body) throw new PhotoError(`Photo inaccessible : ${url.slice(0, 120)}`);
  const len = Number(res.headers.get("content-length") ?? 0);
  if (len > MAX_PHOTO_BYTES) throw new PhotoError(`Photo trop lourde (10 Mo maximum) : ${url.slice(0, 120)}`);
  const chunks: Uint8Array[] = [];
  let total = 0;
  const reader = res.body.getReader();
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    total += value.byteLength;
    if (total > MAX_PHOTO_BYTES) {
      await reader.cancel();
      throw new PhotoError(`Photo trop lourde (10 Mo maximum) : ${url.slice(0, 120)}`);
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

/** Valide puis télécharge 0 à 8 URL ; renvoie les tampons (traités ensuite dans la transaction du lot). */
export async function fetchPhotoUrls(urls: unknown): Promise<{ url: string; buf: Buffer }[]> {
  if (urls == null) return [];
  const list = (Array.isArray(urls) ? urls : String(urls).split(/[\s;,|]+/)).map((u) => String(u).trim()).filter(Boolean);
  if (list.length > MAX_PHOTOS) throw new PhotoError(`${MAX_PHOTOS} photos maximum par lot.`);
  const out: { url: string; buf: Buffer }[] = [];
  for (const url of list) out.push({ url, buf: await fetchPhotoFromUrl(url) });
  return out;
}

/** Nettoyage (cron) : photos en attente jamais rattachées depuis plus de 7 jours. */
export async function purgeOrphanPhotos(q?: Queryable) {
  const db = q ?? (await getDb());
  const rows = await db.query<PhotoRow>("delete from lot_photos where lot_id is null and created_at < now() - interval '7 days' returning *");
  for (const p of rows) {
    const shared = await db.one<{ n: number }>("select count(*)::int as n from lot_photos where storage_path = $1", [p.storage_path]);
    if (!shared?.n) await deleteFiles(keysOf(p), db);
  }
  return rows.length;
}
