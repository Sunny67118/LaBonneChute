/**
 * Masquage automatique des journaux : aucune valeur secrète ni donnée personnelle ne doit sortir dans les logs.
 * - clés dont le nom évoque un secret → « [masqué] » ;
 * - motifs reconnus dans les chaînes (clés d'API, jetons, e-mails, URL avec mot de passe) → remplacés.
 */
const SENSITIVE_KEY = /(pass(word)?|secret|token|api[_-]?key|authorization|cookie|session|siret|phone|telephone|iban|card|cvc|email)/i;
const PATTERNS: [RegExp, string][] = [
  [/\b(sk|rk)_(live|test)_[0-9A-Za-z]+/g, "[clé-stripe]"],
  [/\bwhsec_[0-9A-Za-z_-]+/g, "[secret-webhook]"],
  [/\bsk-ant-[0-9A-Za-z_-]+/g, "[clé-anthropic]"],
  [/\b(AIza[0-9A-Za-z_-]{20,}|AQ\.Ab[0-9A-Za-z_-]{20,})/g, "[clé-google]"],
  [/\blbc_live_[0-9A-Za-z_-]+/g, "[clé-lbc]"],
  [/\beyJ[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]{10,}\.[0-9A-Za-z_-]*/g, "[jwt]"],
  [/(postgres(?:ql)?:\/\/[^:\s/]+:)[^@\s]+@/g, "$1[masqué]@"],
  [/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g, "[e-mail]"],
  [/([?&](key|token|secret|signature)=)[^&\s]+/gi, "$1[masqué]"],
];

export function redactString(s: string): string {
  return PATTERNS.reduce((acc, [re, rep]) => acc.replace(re, rep), s);
}

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 6) return "[…]";
  if (typeof value === "string") return redactString(value);
  if (Array.isArray(value)) return value.map((v) => redact(v, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEY.test(k) ? "[masqué]" : redact(v, depth + 1);
    return out;
  }
  return value;
}
