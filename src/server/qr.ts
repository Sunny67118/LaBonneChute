import "server-only";
import QRCode from "qrcode";

/**
 * QR codes : générés sur le serveur (bibliothèque `qrcode`, aucun service tiers ne voit les URL),
 * correction d'erreur élevée (H, 30 %), marge blanche de 4 modules (norme), simple lien public.
 * Jamais de jeton, de session ni d'identifiant d'organisation dans un QR : scanner un QR n'autorise rien.
 */

/** URL canonique d'un chemin, toujours en HTTPS, sans paramètre ni fragment. */
export function canonicalUrl(pathname = "/"): string {
  const base = new URL(process.env.NEXT_PUBLIC_APP_URL || "https://labonnechute.vercel.app");
  base.protocol = "https:";
  if (base.port === "80" || base.port === "443") base.port = "";
  const u = new URL(pathname, base.origin);
  u.search = "";
  u.hash = "";
  return u.toString();
}

export async function qrSvg(url: string, size = 220): Promise<string> {
  return QRCode.toString(url, { type: "svg", errorCorrectionLevel: "H", margin: 4, width: size, color: { dark: "#000000", light: "#ffffff" } });
}
