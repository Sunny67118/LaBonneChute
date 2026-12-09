import "server-only";
import { createHash } from "node:crypto";
import { UserError } from "@/lib/errors";

export const MIN_PASSWORD_LENGTH = 12;

/**
 * Vérifie un mot de passe contre les fuites connues (Have I Been Pwned, k-anonymat) :
 * seuls les 5 premiers caractères de l'empreinte SHA-1 sont envoyés, jamais le mot de passe.
 * En cas d'indisponibilité du service : on n'empêche pas l'utilisateur (fail-open, journalisé).
 */
export async function isPwnedPassword(password: string): Promise<boolean> {
  if (process.env.DISABLE_PUBLIC_APIS === "true") return false;
  const sha1 = createHash("sha1").update(password).digest("hex").toUpperCase();
  const prefix = sha1.slice(0, 5);
  const suffix = sha1.slice(5);
  try {
    const r = await fetch(`https://api.pwnedpasswords.com/range/${prefix}`, { headers: { "Add-Padding": "true" }, signal: AbortSignal.timeout(3000) });
    if (!r.ok) return false;
    const body = await r.text();
    return body.split("\n").some((l) => {
      const [suf, count] = l.trim().split(":");
      return suf === suffix && Number(count) > 0;
    });
  } catch {
    return false;
  }
}

/** Politique : 12 caractères minimum, pas dans les fuites connues. Lève une UserError explicite. */
export async function assertStrongPassword(password: string, email?: string) {
  if (password.length < MIN_PASSWORD_LENGTH) throw new UserError(`Mot de passe : ${MIN_PASSWORD_LENGTH} caractères minimum.`);
  if (password.length > 200) throw new UserError("Mot de passe trop long.");
  if (email && password.toLowerCase().includes(email.split("@")[0].toLowerCase()) && email.split("@")[0].length >= 4) throw new UserError("Le mot de passe ne doit pas contenir votre adresse e-mail.");
  if (await isPwnedPassword(password)) throw new UserError("Ce mot de passe figure dans des fuites de données connues : choisissez-en un autre.");
}
