/** Détection et masquage des coordonnées avant paiement (anti-contournement). */
const PATTERNS: RegExp[] = [
  /[\w.+-]+@[\w-]+\.[\w.-]+/gi, // e-mail
  /(?:\+33\s?|0)[1-9](?:[\s.-]?\d{2}){4}/g, // téléphone FR
  /\b(?:https?:\/\/|www\.)\S+/gi, // liens
  /\b\d{2}[\s.]?\d{2}[\s.]?\d{2}[\s.]?\d{2}[\s.]?\d{2}\b/g, // suite de 10 chiffres
];

export function maskContacts(text: string): { text: string; masked: boolean } {
  let masked = false;
  let out = text;
  for (const p of PATTERNS) {
    out = out.replace(p, () => {
      masked = true;
      return "[coordonnées masquées avant paiement]";
    });
  }
  return { text: out, masked };
}
