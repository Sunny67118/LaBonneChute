import "server-only";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { UserError } from "@/lib/errors";

/**
 * Chaîne de traitement des photos de lots.
 * 1. Type réel vérifié par signature binaire (jamais l'extension ni le Content-Type annoncé).
 * 2. HEIC/HEIF (iPhone) converti en JPEG (libvips n'embarque pas le décodeur HEVC).
 * 3. Orientation EXIF appliquée AVANT suppression des métadonnées (sinon photo couchée).
 * 4. Ré-encodage complet : EXIF, GPS, XMP, ICC et tout contenu caché disparaissent.
 * 5. Variantes 400 / 800 / 1600 px en WebP et AVIF + vignette floue (placeholder) + empreinte SHA-256.
 */

export const PHOTO_WIDTHS = [400, 800, 1600] as const;
export const PHOTO_FORMATS = ["webp", "avif"] as const;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
export const MAX_INPUT_PIXELS = 50_000_000; // ~ 8 000 × 6 000 : au-delà, refus (bombe de décompression)

export type PhotoMime = "image/jpeg" | "image/png" | "image/webp" | "image/heic" | "image/avif";

export function sniffImage(buf: Buffer): PhotoMime | null {
  if (buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return "image/jpeg";
  if (buf.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (buf.subarray(0, 4).toString("latin1") === "RIFF" && buf.subarray(8, 12).toString("latin1") === "WEBP") return "image/webp";
  if (buf.subarray(4, 8).toString("latin1") === "ftyp") {
    const brand = buf.subarray(8, 12).toString("latin1");
    if (/^avi[fs]$/.test(brand)) return "image/avif";
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1)$/.test(brand)) return "image/heic";
  }
  return null;
}

export class PhotoError extends UserError {}

export interface PhotoHints {
  dark: boolean;
  blurry: boolean;
  luminance: number;
  sharpness: number;
}

export interface ProcessedPhoto {
  files: { suffix: string; buf: Buffer; contentType: string }[];
  width: number;
  height: number;
  blur: string;
  hash: string;
  hints: PhotoHints;
}

async function toDecodable(buf: Buffer, mime: PhotoMime): Promise<Buffer> {
  if (mime !== "image/heic") return buf;
  try {
    const { default: convert } = await import("heic-convert");
    const out = await convert({ buffer: new Uint8Array(buf), format: "JPEG", quality: 0.92 });
    return Buffer.from(out);
  } catch {
    throw new PhotoError("Photo HEIC illisible : exportez-la en JPEG depuis votre téléphone.");
  }
}

/** Indications « trop sombre » / « floue » calculées sur la variante 800 px (pas bloquant). */
async function hintsOf(img: Buffer): Promise<PhotoHints> {
  // stats() porte sur l'image d'entrée (pas sur le résultat d'un greyscale()) : luminance calculée depuis R, V, B.
  const st = await sharp(img).removeAlpha().stats();
  const [r, g, b] = st.channels.length >= 3 ? st.channels : [st.channels[0], st.channels[0], st.channels[0]];
  const luminance = Math.round(0.2126 * r.mean + 0.7152 * g.mean + 0.0722 * b.mean);
  const sharpness = Math.round(st.sharpness * 100) / 100;
  return { luminance, sharpness, dark: luminance < 45, blurry: sharpness < 0.45 };
}

/** `rotate` : rotation manuelle supplémentaire (90/180/270), appliquée après l'orientation EXIF. */
export async function processPhoto(input: Buffer, opts: { rotate?: number } = {}): Promise<ProcessedPhoto> {
  if (input.length === 0) throw new PhotoError("Fichier vide.");
  if (input.length > MAX_PHOTO_BYTES) throw new PhotoError("Photo trop lourde (10 Mo maximum).");
  const mime = sniffImage(input);
  if (!mime) throw new PhotoError("Format non pris en charge : JPEG, PNG, WebP, HEIC ou AVIF uniquement.");
  const decodable = await toDecodable(input, mime);
  let base: ReturnType<typeof sharp>;
  try {
    base = sharp(decodable, { limitInputPixels: MAX_INPUT_PIXELS, failOn: "error" });
    const meta = await base.metadata();
    if (!meta.width || !meta.height) throw new Error("dimensions");
  } catch (e) {
    if (e instanceof PhotoError) throw e;
    throw new PhotoError("Image illisible ou trop grande (50 mégapixels maximum).");
  }
  // .rotate() sans argument = applique l'orientation EXIF ; ensuite la rotation manuelle éventuelle.
  let oriented = await base.rotate().toBuffer();
  const extra = ((opts.rotate ?? 0) % 360 + 360) % 360;
  if (extra) oriented = await sharp(oriented).rotate(extra).toBuffer();
  const normalized = sharp(oriented).toColourspace("srgb");
  const { width = 0, height = 0 } = await sharp(oriented).metadata();

  const files: ProcessedPhoto["files"] = [];
  let w800: Buffer | null = null;
  let w1600: Buffer | null = null;
  for (const w of PHOTO_WIDTHS) {
    const resized = normalized.clone().resize({ width: w, height: w, fit: "inside", withoutEnlargement: true });
    const webp = await resized.clone().webp({ quality: w === 400 ? 72 : 80 }).toBuffer();
    const avif = await resized.clone().avif({ quality: 55, effort: 2 }).toBuffer();
    files.push({ suffix: `${w}.webp`, buf: webp, contentType: "image/webp" }, { suffix: `${w}.avif`, buf: avif, contentType: "image/avif" });
    if (w === 800) w800 = webp;
    if (w === 1600) w1600 = webp;
  }
  const tiny = await normalized.clone().resize({ width: 16, height: 16, fit: "inside" }).webp({ quality: 40 }).toBuffer();
  return {
    files,
    width,
    height,
    blur: `data:image/webp;base64,${tiny.toString("base64")}`,
    hash: createHash("sha256").update(w1600!).digest("hex"),
    hints: await hintsOf(w800!),
  };
}
