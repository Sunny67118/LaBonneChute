import "server-only";
import { lookup } from "node:dns/promises";
import { isIP } from "node:net";

/**
 * Protection SSRF.
 * - Appels sortants de la plateforme : uniquement vers des hôtes autorisés (ALLOWED_HOSTS).
 * - Webhooks définis par les utilisateurs : HTTPS obligatoire en production, et refus de toute adresse
 *   interne / privée / de bouclage / lien-local, vérifié à l'enregistrement ET à chaque envoi (anti-DNS rebinding).
 */
export const ALLOWED_HOSTS = new Set([
  "recherche-entreprises.api.gouv.fr",
  "api-adresse.data.gouv.fr",
  "api.pwnedpasswords.com",
  "generativelanguage.googleapis.com",
  "api.anthropic.com",
  "api.resend.com",
]);

export function assertAllowedHost(url: string) {
  const u = new URL(url);
  const supabase = process.env.SUPABASE_URL ? new URL(process.env.SUPABASE_URL).host : null;
  if (u.protocol !== "https:" || !(ALLOWED_HOSTS.has(u.host) || u.host === supabase)) throw new Error(`Hôte sortant non autorisé : ${u.host}`);
}

/** Adresse IP privée, réservée, de bouclage ou lien-local (IPv4 et IPv6). */
export function isPrivateIp(ip: string): boolean {
  if (isIP(ip) === 4) {
    const [a, b] = ip.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 || (a === 100 && b >= 64 && b <= 127) || (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 192 && b === 0) || (a === 198 && (b === 18 || b === 19)) || a >= 224
    );
  }
  const v = ip.toLowerCase();
  if (v === "::" || v === "::1") return true;
  if (v.startsWith("::ffff:")) return isPrivateIp(v.slice(7));
  return v.startsWith("fc") || v.startsWith("fd") || v.startsWith("fe8") || v.startsWith("fe9") || v.startsWith("fea") || v.startsWith("feb") || v.startsWith("ff");
}

export async function assertPublicWebhookUrl(url: string) {
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    throw new Error("URL invalide");
  }
  const prod = process.env.NODE_ENV === "production";
  if (u.protocol !== "https:" && (prod || u.protocol !== "http:")) throw new Error("HTTPS obligatoire");
  if (u.username || u.password) throw new Error("URL avec identifiants refusée");
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|metadata\.google\.internal)$/i.test(host)) throw new Error("Adresse interne refusée");
  const ips = isIP(host) ? [host] : (await lookup(host, { all: true })).map((a) => a.address);
  if (ips.length === 0 || ips.some(isPrivateIp)) throw new Error("Adresse interne ou privée refusée");
}
