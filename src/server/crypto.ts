import "server-only";
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";

export function secret() {
  const s = process.env.APP_SECRET;
  if (!s) {
    if (process.env.NODE_ENV === "production") throw new Error("APP_SECRET manquant");
    return "dev-secret-ne-pas-utiliser-en-production";
  }
  return s;
}

export const sha256 = (s: string | Buffer) => createHash("sha256").update(s).digest("hex");
export const randomToken = (bytes = 32) => randomBytes(bytes).toString("base64url");
export const hmac = (data: string, key = secret()) => createHmac("sha256", key).update(data).digest("hex");

export function safeEqual(a: string, b: string) {
  const ba = Buffer.from(a);
  const bb = Buffer.from(b);
  return ba.length === bb.length && timingSafeEqual(ba, bb);
}

/** Référence lisible : préfixe + date + aléa (ex. LOT-2612-7KQ3). */
export function humanRef(prefix: string) {
  const d = new Date();
  const ym = `${String(d.getFullYear()).slice(2)}${String(d.getMonth() + 1).padStart(2, "0")}`;
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const rnd = Array.from(randomBytes(5), (b) => alphabet[b % alphabet.length]).join("");
  return `${prefix}-${ym}-${rnd}`;
}

/** Chiffrement symétrique AES-256-GCM (clé dérivée d'APP_SECRET) pour les secrets stockés en base (TOTP). */
const encKey = () => createHash("sha256").update(`enc:${secret()}`).digest();

export function encrypt(plain: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", encKey(), iv);
  const data = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [iv, c.getAuthTag(), data].map((b) => b.toString("base64url")).join(".");
}

export function decrypt(payload: string): string {
  const [iv, tag, data] = payload.split(".").map((p) => Buffer.from(p, "base64url"));
  const d = createDecipheriv("aes-256-gcm", encKey(), iv);
  d.setAuthTag(tag);
  return Buffer.concat([d.update(data), d.final()]).toString("utf8");
}
