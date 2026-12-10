import { describe, expect, it, beforeAll } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { getDb, migrate } from "@/server/db";
import { InterestSchema, listErpConnectors, registerErpInterest } from "@/server/erp-connectors";
import { ILLUSTRATIONS } from "@/components/illustrations";

/** P7 : illustrations (budget, aucun logo de tiers), statuts des connecteurs, consentement « Être prévenu ». */
const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(path.join(dir, f)).isDirectory() ? walk(path.join(dir, f)) : [path.join(dir, f)]));

describe("Illustrations", () => {
  it("chaque SVG statique pèse moins de 40 Ko et n'embarque aucune image externe", () => {
    const files = walk("public/illustrations").filter((f) => f.endsWith(".svg"));
    expect(files.length).toBe(ILLUSTRATIONS.length);
    for (const f of files) {
      const svg = readFileSync(f, "utf8");
      expect(Buffer.byteLength(svg), f).toBeLessThan(40 * 1024);
      expect(svg, f).not.toMatch(/<image|data:image|href="http/i);
    }
  });

  it("aucun fichier de logo de tiers dans le dépôt public ni dans les illustrations", () => {
    const files = [...walk("public"), ...walk("src/components/illustrations")].map((f) => f.toLowerCase());
    const thirdParty = /(sap|divalto|stripe|google|microsoft|oracle|sage|cegid)[^/]*\.(svg|png|jpe?g|webp|gif)$/;
    expect(files.filter((f) => thirdParty.test(f))).toEqual([]);
    // Les seuls fichiers « logo » autorisés sont ceux de notre propre marque.
    expect(files.filter((f) => /logo/.test(path.basename(f)) && !f.startsWith("public/brand"))).toEqual([]);
  });

  it("aucun nom d'éditeur, de visage ou d'emoji dans les dessins", () => {
    for (const { slug, title, Component } of ILLUSTRATIONS) {
      const svg = renderToStaticMarkup(createElement(Component, { title }));
      expect(svg, slug).not.toMatch(/SAP|Divalto/);
      expect(svg, slug).not.toMatch(/\p{Extended_Pictographic}/u);
    }
  });
});

describe("Connecteurs ERP", () => {
  beforeAll(async () => {
    await migrate(await getDb());
  });

  it("SAP et Divalto sont « En préparation » par défaut", async () => {
    const list = await listErpConnectors();
    expect(list.map((c) => c.code).sort()).toEqual(["divalto", "sap"]);
    expect(list.every((c) => c.status === "en_preparation")).toBe(true);
  });

  it("« Être prévenu » exige le consentement et une adresse valide", async () => {
    expect(InterestSchema.safeParse({ connector: "sap", email: "a@exemple.invalid" }).success).toBe(false);
    expect(InterestSchema.safeParse({ connector: "sap", email: "pas-un-email", consent: "on" }).success).toBe(false);
    const ok = InterestSchema.parse({ connector: "sap", email: "Test@Exemple.invalid", consent: "on" });
    await registerErpInterest(ok);
    await registerErpInterest(ok); // idempotent
    const db = await getDb();
    const rows = await db.query<{ email: string; consent_at: string }>("select email, consent_at from erp_interest where connector = 'sap'");
    expect(rows).toHaveLength(1);
    expect(rows[0].email).toBe("test@exemple.invalid");
    expect(rows[0].consent_at).toBeTruthy();
  });
});
