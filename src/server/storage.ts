import "server-only";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import path from "node:path";
import { hmac, randomToken, safeEqual } from "./crypto";
import { getDb, type BaseQueryable } from "./db";

/**
 * Stockage de fichiers privés (photos, PDF).
 * - SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY → Supabase Storage (bucket privé SUPABASE_BUCKET, défaut "lbc-private").
 * - sinon, si DATABASE_URL est renseigné → table `stored_files` en base (hébergement sans disque persistant : Vercel).
 * - sinon → disque local (.data/storage).
 * STORAGE_DRIVER=supabase|db|local force un choix. Accès toujours via URL signée à durée limitée.
 */

const LOCAL_ROOT = process.env.STORAGE_DIR ?? path.join(process.cwd(), ".data", "storage");
type Driver = "supabase" | "db" | "local";
function driver(): Driver {
  const forced = process.env.STORAGE_DRIVER;
  if (forced === "supabase" || forced === "db" || forced === "local") return forced;
  if (process.env.SUPABASE_URL && process.env.SUPABASE_SERVICE_ROLE_KEY) return "supabase";
  return process.env.DATABASE_URL ? "db" : "local";
}
export const storageDriverLabel = () => ({ supabase: "Supabase Storage", db: "Base de données", local: "Disque local" })[driver()];
const bucket = () => process.env.SUPABASE_BUCKET || "lbc-private";

export const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif"];
export const MAX_UPLOAD_BYTES = 8 * 1024 * 1024;

/** Vérifie le type réel du fichier (signature binaire), pas seulement l'extension. */
export function sniffMime(buf: Buffer): string | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString() === "RIFF" && buf.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (buf.subarray(4, 8).toString() === "ftyp" && /hei|mif|heix|hevc/.test(buf.subarray(8, 12).toString())) return "image/heic";
  if (buf.subarray(0, 4).toString() === "%PDF") return "application/pdf";
  return null;
}

/** `q` : transaction en cours (pilote « db »), pour que le fichier soit écrit dans la même transaction. */
export async function putFile(prefix: string, buf: Buffer, ext: string, contentType: string, q?: BaseQueryable): Promise<string> {
  return putFileAt(`${prefix}/${Date.now()}-${randomToken(8)}.${ext}`, buf, contentType, q);
}

/** Nouvelle clé unique sous `prefix`, sans extension (variantes d'une photo). */
export const newKeyBase = (prefix: string) => `${prefix}/${Date.now()}-${randomToken(8)}`;

export async function putFileAt(key: string, buf: Buffer, contentType: string, q?: BaseQueryable): Promise<string> {
  if (key.includes("..")) throw new Error("Chemin invalide");
  if (driver() === "db") {
    await (q ?? (await getDb())).query("insert into stored_files(key, content_type, data) values ($1, $2, $3)", [key, contentType, buf]);
    return key;
  }
  if (driver() === "supabase") {
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${bucket()}/${key}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": contentType },
      body: new Uint8Array(buf),
    });
    if (!res.ok) throw new Error(`Échec de l'envoi du fichier (${res.status})`);
    return key;
  }
  const full = path.join(LOCAL_ROOT, key);
  await mkdir(path.dirname(full), { recursive: true });
  await writeFile(full, buf);
  return key;
}

export async function deleteFiles(keys: string[], q?: BaseQueryable): Promise<void> {
  const list = keys.filter((k) => k && !k.includes(".."));
  if (!list.length) return;
  if (driver() === "db") {
    await (q ?? (await getDb())).query("delete from stored_files where key = any($1)", [list]);
    return;
  }
  if (driver() === "supabase") {
    await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${bucket()}`, {
      method: "DELETE",
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify({ prefixes: list }),
    }).catch(() => undefined);
    return;
  }
  await Promise.all(list.map((k) => rm(path.join(LOCAL_ROOT, k), { force: true })));
}

export async function getFile(key: string): Promise<Buffer> {
  if (key.includes("..")) throw new Error("Chemin invalide");
  if (driver() === "db") {
    const row = await (await getDb()).one<{ data: Buffer | Uint8Array }>("select data from stored_files where key = $1", [key]);
    if (!row) throw new Error("Fichier introuvable");
    return Buffer.from(row.data);
  }
  if (driver() === "supabase") {
    const res = await fetch(`${process.env.SUPABASE_URL}/storage/v1/object/${bucket()}/${key}`, {
      headers: { Authorization: `Bearer ${process.env.SUPABASE_SERVICE_ROLE_KEY}` },
    });
    if (!res.ok) throw new Error("Fichier introuvable");
    return Buffer.from(await res.arrayBuffer());
  }
  return readFile(/*turbopackIgnore: true*/ path.join(/*turbopackIgnore: true*/ LOCAL_ROOT, key));
}

/** URL signée (HMAC) valable `ttlSeconds`, servie par /api/files. */
export function signedUrl(key: string, ttlSeconds = 3600) {
  // Expiration arrondie à l'heure : même URL pendant une heure → le navigateur peut la mettre en cache.
  const exp = Math.ceil((Date.now() / 1000 + ttlSeconds) / 3600) * 3600;
  const sig = hmac(`${key}:${exp}`);
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}?exp=${exp}&sig=${sig}`;
}

export function verifySignature(key: string, exp: string | null, sig: string | null) {
  if (!exp || !sig) return false;
  if (Number(exp) < Date.now() / 1000) return false;
  return safeEqual(hmac(`${key}:${exp}`), sig);
}
