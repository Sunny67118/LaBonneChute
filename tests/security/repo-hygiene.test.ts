import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { execSync } from "node:child_process";
import { isDemoMode } from "@/lib/demo";

// Motifs partagés avec le hook pre-commit et la vérification du bundle client.
const PATTERNS: RegExp[] = [
  /\b(sk|rk)_(live|test)_[0-9A-Za-z]{16,}/,
  /\bwhsec_[0-9A-Za-z]{16,}/,
  /\bsk-ant-[0-9A-Za-z_-]{20,}/,
  /\b(AIza[0-9A-Za-z_-]{35}|AQ\.Ab[0-9A-Za-z_-]{30,})/,
  /postgres(?:ql)?:\/\/[^:\s/'"]+:[^@\s'"]{8,}@/,
  /-----BEGIN [A-Z ]*PRIVATE KEY-----/,
];

describe("hygiène du dépôt (I1)", () => {
  it(".gitignore exclut les fichiers sensibles", () => {
    const gi = readFileSync(".gitignore", "utf8");
    for (const p of [".env*", "!.env.example", "*.pem", "*.key", ".vercel", "/node_modules", "/.next/", "*.dump", "/exports/"]) expect(gi).toContain(p);
  });

  it(".env.example ne contient aucune vraie valeur secrète", () => {
    const env = readFileSync(".env.example", "utf8");
    for (const re of PATTERNS) expect(re.test(env)).toBe(false);
    for (const k of ["GEMINI_API_KEY", "STRIPE_SECRET_KEY", "SUPABASE_SERVICE_ROLE_KEY", "ANTHROPIC_API_KEY", "RESEND_API_KEY", "APP_SECRET"]) {
      const line = env.split("\n").find((l) => l.startsWith(`${k}=`));
      expect(line, k).toBeDefined();
      expect(line!.slice(k.length + 1).trim(), k).toBe("");
    }
    expect(env).not.toMatch(/NEXT_PUBLIC_[A-Z_]*(KEY|SECRET)/);
  });

  it("aucun fichier suivi par Git ne contient de secret", () => {
    const files = execSync("git ls-files", { encoding: "utf8" }).split("\n").filter((f) => f && !f.startsWith("node_modules/") && f !== "package-lock.json" && !/\.(png|jpe?g|webp|avif|ico|pdf|heic)$/i.test(f));
    expect(files.some((f) => /(^|\/)\.env(?!\.example$)/.test(f))).toBe(false);
    const leaks: string[] = [];
    for (const f of files) {
      let text = "";
      try { text = readFileSync(f, "utf8"); } catch { continue; }
      if (PATTERNS.some((re) => re.test(text))) leaks.push(f);
    }
    expect(leaks).toEqual([]);
  });

  it("DEMO_MODE est activé par défaut et désactivable", () => {
    const prev = process.env.DEMO_MODE;
    delete process.env.DEMO_MODE;
    expect(isDemoMode()).toBe(true);
    process.env.DEMO_MODE = "false";
    expect(isDemoMode()).toBe(false);
    process.env.DEMO_MODE = "true";
    expect(isDemoMode()).toBe(true);
    if (prev === undefined) delete process.env.DEMO_MODE; else process.env.DEMO_MODE = prev;
  });
});
