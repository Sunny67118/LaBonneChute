import { afterEach, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import jsQR from "jsqr";
import { readFileSync } from "node:fs";
import { canonicalUrl, qrSvg } from "@/server/qr";

async function decode(svg: string, withLogo: boolean) {
  const size = 440;
  let img = sharp(Buffer.from(svg)).resize(size, size).flatten({ background: "#ffffff" });
  if (withLogo) {
    const logo = await sharp(readFileSync("public/brand/logo_la_bonne_chute_black.svg")).resize(Math.round(size * 0.16)).flatten({ background: "#ffffff" }).png().toBuffer();
    img = sharp(await img.png().toBuffer()).composite([{ input: logo, gravity: "center" }]);
  }
  const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
  return jsQR(new Uint8ClampedArray(data), info.width, info.height)?.data ?? null;
}

afterEach(() => vi.unstubAllEnvs());

describe("QR « Ouvrir sur mon téléphone »", () => {
  it("URL canonique de l'accueil, toujours en HTTPS, sans paramètre ni fragment", () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "http://labonnechute.example:80/?ref=x#y");
    expect(canonicalUrl("/")).toBe("https://labonnechute.example/");
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://labonnechute.example");
    expect(canonicalUrl("/app/vendre/declarer?token=abc")).toBe("https://labonnechute.example/app/vendre/declarer");
  });

  it("le QR décodé donne exactement l'URL de l'accueil, même avec le petit logo central (correction H)", async () => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://labonnechute.example");
    const url = canonicalUrl("/");
    const svg = await qrSvg(url, 220);
    expect(await decode(svg, false)).toBe("https://labonnechute.example/");
    expect(await decode(svg, true)).toBe("https://labonnechute.example/");
    expect(url).not.toMatch(/[?#]|token|session/i);
  });

  it("aucun QR de l'application n'embarque de jeton d'organisation", () => {
    for (const f of ["src/app/app/compte/page.tsx", "src/app/app/vendre/qr/page.tsx", "src/components/landing/open-on-phone.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/qr_token/);
    }
  });
});
