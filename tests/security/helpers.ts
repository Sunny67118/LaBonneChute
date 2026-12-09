import { encrypt, decrypt } from "@/server/crypto";
import { signedUrl, verifySignature } from "@/server/storage";

export { encrypt, decrypt };

/** Valeurs FACTICES construites à l'exécution (aucune vraie clé, rien que les scanners puissent confondre). */
export const fake = {
  google: () => ["AQ", "Ab" + "z".repeat(30)].join("."),
  stripe: () => ["sk", "live", "x".repeat(24)].join("_"),
};

export function signedUrlFor(key: string) {
  const u = new URL(signedUrl(key, 60), "http://x");
  const exp = u.searchParams.get("exp");
  const sig = u.searchParams.get("sig");
  return {
    ok: verifySignature(key, exp, sig),
    tampered: verifySignature("lots/autre/photo.jpg", exp, sig),
    expired: verifySignature(key, String(Math.floor(Date.now() / 1000) - 10), sig),
  };
}
