import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "./photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { catalogSearch, createLot } from "@/server/lots";
import { setEmbedderForTests, type Embedder } from "@/server/search/embedder";
import { fold, stem } from "@/lib/search-lexicon";

/**
 * Modèle FACTICE et déterministe (sac de racines haché sur 256 dimensions, normalisé) : teste la mécanique
 * (index, cache, filtres, repli) sans télécharger le vrai modèle. La qualité du vrai modèle est vérifiée à part.
 */
let calls = 0;
const fake: Embedder = {
  model: "fake-bow",
  async embed(texts) {
    calls += texts.length;
    return texts.map((t) => {
      const v = new Float32Array(256);
      for (const w of fold(t).split(" ").filter((x) => x.length >= 3)) {
        let h = 0;
        for (const c of stem(w)) h = (h * 31 + c.charCodeAt(0)) >>> 0;
        v[h % 256] += 1;
      }
      const n = Math.hypot(...v) || 1;
      return v.map((x) => x / n);
    });
  },
};

let db: Db;
let seller: string;
const ids: Record<string, string> = {};

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
  setEmbedderForTests(fake);
  seller = (await db.one<{ id: string }>(
    "insert into organizations(name, lat, lng, can_sell, can_buy, address, city) values ('Vendeur recherche',48.58,7.75,true,false,'1 rue Test','Testville') returning id",
  ))!.id;
  const photos = await testPhotos(db);
  for (const [k, input] of Object.entries({
    pmma: { material: "plastique", form: "plaque", grade: "PMMA", estimated_weight_kg: 120, price_per_t_eur: 800 },
    laiton: { material: "cuivre_laiton", form: "barre", grade: "CuZn39Pb3", estimated_weight_kg: 80, price_per_t_eur: 4000 },
    chene: { material: "bois", form: "vrac", grade: "Chêne massif", estimated_weight_kg: 400, price_per_t_eur: 300 },
  }))
    ids[k] = (await createLot(seller, { ...input, publish: true }, { source: "manuel", seedPhotos: photos }, db)).id;
});
afterAll(() => setEmbedderForTests(null));

describe("Recherche intelligente du catalogue", () => {
  it("comprend un usage : « vitrine transparente » → la plaque PMMA en tête", async () => {
    const r = await catalogSearch(null, { q: "vitrine transparente" });
    expect(r.mode).toBe("semantique");
    expect(r.lots[0]?.id).toBe(ids.pmma);
    expect(r.lots.some((l) => l.id === ids.chene)).toBe(false);
  });
  it("« raccords de plomberie » → le laiton", async () => {
    const r = await catalogSearch(null, { q: "raccords de plomberie" });
    expect(r.lots[0]?.id).toBe(ids.laiton);
  });
  it("respecte les filtres (matière) et ne renvoie jamais le vecteur au navigateur", async () => {
    const r = await catalogSearch(null, { q: "vitrine transparente", material: "bois" });
    expect(r.lots.every((l) => l.material === "bois")).toBe(true);
    const all = await catalogSearch(null, { q: "chêne pour une table" });
    expect(all.lots[0]?.title).toMatch(/Chêne/);
    expect(Object.keys(all.lots[0]!)).not.toContain("embedding");
  });
  it("met les vecteurs en cache et ne recalcule que les lots modifiés", async () => {
    await catalogSearch(null, { q: "plexiglas" });
    calls = 0;
    await catalogSearch(null, { q: "plexiglas" });
    expect(calls).toBe(1); // seulement la requête
    await db.query("update lots set description = 'Plaques de plexiglas neuves' where id = $1", [ids.pmma]);
    calls = 0;
    await catalogSearch(null, { q: "plexiglas" });
    expect(calls).toBe(2); // la requête + le lot modifié
    const n = await db.one<{ n: number }>("select count(*)::int as n from lot_search_index");
    expect(n!.n).toBeGreaterThan(3);
  });
  it("repli sur les mots-clés quand la recherche intelligente est désactivée", async () => {
    process.env.SEMANTIC_SEARCH = "off";
    try {
      const r = await catalogSearch(null, { q: "PMMA" });
      expect(r.mode).toBe("mots-cles");
      expect(r.lots.map((l) => l.id)).toContain(ids.pmma);
    } finally {
      delete process.env.SEMANTIC_SEARCH;
    }
  });
});
