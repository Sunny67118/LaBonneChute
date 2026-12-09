import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((f) => {
    const p = path.join(dir, f);
    return statSync(p).isDirectory() ? files(p) : /\.(tsx?|sql)$/.test(p) ? [p] : [];
  });
}

const SOURCES = [...files("src"), ...files("supabase")];

describe("règles de vocabulaire (cahier des charges)", () => {
  it("n'emploie jamais « crédit carbone » ni « certificat carbone »", () => {
    const hits = SOURCES.filter((f) => /cr[ée]dits? carbone|certificats? carbone/i.test(readFileSync(f, "utf8")));
    expect(hits).toEqual([]);
  });

  it("ne présente jamais le BSD comme obligatoire", () => {
    const hits = SOURCES.filter((f) => /BSD[^.\n]{0,40}(obligatoire|requis|imposé)/i.test(readFileSync(f, "utf8").replace(/non obligatoire|pas obligatoire|n'est pas obligatoire/gi, "")));
    expect(hits).toEqual([]);
  });
});
