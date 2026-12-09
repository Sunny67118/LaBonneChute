import { afterAll, describe, expect, it } from "vitest";
import { getDb, migrate } from "@/server/db";
import { getFile, putFile, signedUrl, verifySignature } from "@/server/storage";

describe("stockage des fichiers en base (hébergement sans disque : Vercel)", () => {
  process.env.STORAGE_DRIVER = "db";
  afterAll(() => {
    delete process.env.STORAGE_DRIVER;
  });

  it("écrit puis relit un PDF, servi par URL signée", async () => {
    const db = await getDb();
    await migrate(db);
    const pdf = Buffer.from("%PDF-1.4 test La Bonne Chute");
    const key = await putFile("documents/test", pdf, "pdf", "application/pdf");
    expect((await getFile(key)).equals(pdf)).toBe(true);
    const url = new URL(signedUrl(key), "http://x");
    expect(verifySignature(key, url.searchParams.get("exp"), url.searchParams.get("sig"))).toBe(true);
    expect(verifySignature(key, url.searchParams.get("exp"), "0".repeat(64))).toBe(false);
  });
});
