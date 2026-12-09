import { describe, expect, it } from "vitest";
import { base32Encode, otpauthUrl, totpAt, verifyTotp } from "@/lib/totp";
import { redact, redactString } from "@/lib/redact";
import { isPrivateIp, assertPublicWebhookUrl, assertAllowedHost } from "@/server/net-guard";
import { buildCsp } from "@/proxy";
import { encrypt, decrypt, fake, signedUrlFor } from "./helpers";
import { lockMinutesAfter } from "@/app/actions/auth";
import nextConfig from "../../next.config";

describe("TOTP (RFC 6238)", () => {
  const secret = base32Encode(Buffer.from("12345678901234567890"));
  it("vecteurs de test RFC 6238 (SHA-1, 6 chiffres)", () => {
    expect(totpAt(secret, 1)).toBe("287082");
    expect(totpAt(secret, Math.floor(1111111109 / 30))).toBe("081804");
  });
  it("fenêtre ±1 pas, anti-rejeu, format strict", () => {
    const now = 59_000;
    expect(verifyTotp(secret, "287082", now)).toBe(1);
    expect(verifyTotp(secret, "287082", now, 1)).toBeNull();
    expect(verifyTotp(secret, "28708", now)).toBeNull();
    expect(verifyTotp(secret, "abcdef", now)).toBeNull();
    expect(otpauthUrl(secret, "a@b.fr")).toMatch(/^otpauth:\/\/totp\//);
  });
});

describe("Chiffrement des secrets stockés (AES-256-GCM)", () => {
  it("aller-retour et détection d'altération", () => {
    const c = encrypt("JBSWY3DPEHPK3PXP");
    expect(c).not.toContain("JBSWY3DPEHPK3PXP");
    expect(decrypt(c)).toBe("JBSWY3DPEHPK3PXP");
    const parts = c.split(".");
    parts[2] = (parts[2][0] === "A" ? "B" : "A") + parts[2].slice(1);
    expect(() => decrypt(parts.join("."))).toThrow();
  });
});

describe("Journaux sans secrets ni données personnelles", () => {
  it("masque les clés sensibles et les motifs reconnus", () => {
    const out = redact({
      email: "x@y.fr",
      password: "p",
      nested: { note: `clé ${fake.stripe()} et contact a.b@c.fr`, url: ["postgres://u", "motdepasse@h/db"].join(":") },
    }) as { email: string; password: string; nested: { note: string; url: string } };
    expect(out.email).toBe("[masqué]");
    expect(out.password).toBe("[masqué]");
    expect(out.nested.note).not.toMatch(/sk_live_|a\.b@c\.fr/);
    expect(out.nested.url).not.toContain("motdepasse");
    expect(redactString(fake.google())).toBe("[clé-google]");
  });
});

describe("SSRF", () => {
  it("détecte les adresses privées, de bouclage et lien-local", () => {
    for (const ip of ["127.0.0.1", "10.1.2.3", "172.16.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:10.0.0.1"]) expect(isPrivateIp(ip), ip).toBe(true);
    for (const ip of ["8.8.8.8", "151.101.1.1", "2a00:1450:4007::1"]) expect(isPrivateIp(ip), ip).toBe(false);
  });
  it("refuse les webhooks vers des adresses internes", async () => {
    for (const u of ["http://127.0.0.1/x", "https://localhost/x", "https://169.254.169.254/latest/meta-data", "https://10.0.0.5/hook", "https://user:pw@example.org/x", "ftp://example.org/x", "https://metadata.google.internal/"])
      await expect(assertPublicWebhookUrl(u), u).rejects.toThrow();
  });
  it("appels sortants : hôtes autorisés uniquement", () => {
    expect(() => assertAllowedHost("https://api-adresse.data.gouv.fr/search")).not.toThrow();
    expect(() => assertAllowedHost("https://evil.example/")).toThrow();
    expect(() => assertAllowedHost("http://api-adresse.data.gouv.fr/")).toThrow();
  });
});

describe("En-têtes de sécurité", () => {
  it("CSP à nonce, sans 'unsafe-inline' pour les scripts, cadre interdit", () => {
    const csp = buildCsp("abc", false);
    const script = csp.split("; ").find((d) => d.startsWith("script-src"))!;
    expect(script).toContain("'nonce-abc'");
    expect(script).not.toContain("unsafe-inline");
    expect(script).not.toContain("unsafe-eval");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });
  it("HSTS, nosniff, Referrer-Policy, Permissions-Policy (caméra limitée à notre origine)", async () => {
    const all = (await nextConfig.headers!())[0].headers;
    const get = (k: string) => all.find((h) => h.key === k)?.value ?? "";
    expect(get("Strict-Transport-Security")).toMatch(/max-age=\d{8}/);
    expect(get("X-Content-Type-Options")).toBe("nosniff");
    expect(get("Referrer-Policy")).toBe("strict-origin-when-cross-origin");
    expect(get("Permissions-Policy")).toContain("camera=(self)");
    expect(get("X-Frame-Options")).toBe("DENY");
  });
});

describe("Verrouillage progressif", () => {
  it("aucun verrou avant 5 échecs, puis 1, 2, 4… plafonné à 60 min", async () => {
    expect(await lockMinutesAfter(4)).toBe(0);
    expect(await lockMinutesAfter(5)).toBe(1);
    expect(await lockMinutesAfter(7)).toBe(4);
    expect(await lockMinutesAfter(30)).toBe(60);
  });
});

describe("Fichiers privés : URL signées", () => {
  it("signature liée au chemin et à l'expiration", () => {
    expect(signedUrlFor("lots/abc/photo.jpg")).toEqual({ ok: true, tampered: false, expired: false });
  });
});
