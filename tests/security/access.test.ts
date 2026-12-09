import { beforeAll, describe, expect, it } from "vitest";
import { testPhotos } from "../integration/photo-helper";
import { getDb, migrate, type Db } from "@/server/db";
import { seed } from "@/server/seed";
import { createLot, searchCatalog } from "@/server/lots";
import { confirmReception, startPurchase } from "@/server/transactions";
import { authenticateApiKey, createApiKey, revokeApiKey } from "@/server/api-keys";
import { findSession } from "@/server/auth";
import { sha256 } from "@/server/crypto";
import { rateLimit } from "@/server/rate-limit";

let db: Db;
const org = async (name: string, opts: { sell?: boolean; buy?: boolean; plan?: string; sub?: string } = {}) =>
  (await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, plan, subscription_status, address, city)
     values ($1,48.58,7.75,$2,$3,$4,$5,'1 rue Test','Testville') returning id`,
    [name, opts.sell ?? true, opts.buy ?? true, opts.plan ?? "essentiel", opts.sub ?? "none"],
  ))!.id;
const user = async (email: string, admin = false) =>
  (await db.one<{ id: string }>("insert into users(email, full_name, is_admin) values ($1,'Test',$2) returning id", [email, admin]))!.id;

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  await seed(db);
});

describe("Accès croisé entre organisations (A ne voit ni ne modifie rien de B)", () => {
  it("lot brouillon de B invisible au catalogue de A", async () => {
    const a = await org("Accès A");
    const b = await org("Accès B");
    const draft = await createLot(b, { material: "acier", estimated_weight_kg: 900, price_per_t_eur: 400, publish: false }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const visible = await searchCatalog({ lat: 48.58, lng: 7.75 }, {}, a);
    expect(visible.some((l) => l.id === draft.id)).toBe(false);
  });

  it("A ne peut pas confirmer la réception d'une transaction de B", async () => {
    const s = await org("Accès vendeur");
    const b = await org("Accès acheteur B");
    const a = await org("Accès intrus A");
    const u = (await db.one<{ id: string }>("select id from users limit 1"))!.id;
    const lot = await createLot(s, { material: "acier", estimated_weight_kg: 1000, price_per_t_eur: 400, publish: true }, { source: "manuel", seedPhotos: await testPhotos(db) }, db);
    const { tx } = await startPurchase({ lotId: lot.id, buyerOrgId: b, userId: u, logistics: "enlevement" });
    await expect(confirmReception(tx.id, a, 1000, u)).rejects.toThrow(/introuvable/);
  });

  it("A ne peut pas révoquer une clé API de B ; clé révoquée = refusée ; formule descendue = clé suspendue", async () => {
    const a = await org("Clés A", { plan: "connecte", sub: "active" });
    const b = await org("Clés B", { plan: "connecte", sub: "active" });
    const keyB = await createApiKey(b, "ERP B");
    const idB = (await db.one<{ id: string }>("select id from api_keys where key_hash = $1", [sha256(keyB)]))!.id;
    await revokeApiKey(a, idB);
    expect(await authenticateApiKey(`Bearer ${keyB}`)).not.toBeNull();
    // Descente : clé suspendue, pas supprimée
    await db.query("update organizations set plan = 'essentiel', subscription_status = 'none' where id = $1", [b]);
    expect(await authenticateApiKey(`Bearer ${keyB}`)).toBeNull();
    await db.query("update organizations set plan = 'connecte', subscription_status = 'active' where id = $1", [b]);
    expect(await authenticateApiKey(`Bearer ${keyB}`)).not.toBeNull();
    await revokeApiKey(b, idB);
    expect(await authenticateApiKey(`Bearer ${keyB}`)).toBeNull();
    // Seule l'empreinte est stockée
    expect(await db.one("select 1 from api_keys where key_hash = $1 or prefix = $1", [keyB])).toBeNull();
  });
});

describe("Sessions", () => {
  const session = async (userId: string, minutesIdle: number, mfaPending = false) => {
    const token = `t-${Math.random()}`;
    await db.query(
      "insert into sessions(user_id, token_hash, expires_at, last_seen_at, mfa_pending) values ($1,$2, now() + interval '30 days', now() - make_interval(mins => $3), $4)",
      [userId, sha256(token), minutesIdle, mfaPending],
    );
    return sha256(token);
  };

  it("session administrateur expirée après 30 min d'inactivité ; utilisateur : non", async () => {
    const admin = await user("idle-admin@test.local", true);
    const normal = await user("idle-user@test.local");
    expect(await findSession(await session(admin, 31), db)).toBeNull();
    expect(await findSession(await session(admin, 5), db)).not.toBeNull();
    expect(await findSession(await session(normal, 31), db)).not.toBeNull();
  });

  it("session en attente du code TOTP : aucun accès", async () => {
    const u = await user("mfa-pending@test.local");
    expect(await findSession(await session(u, 0, true), db)).toBeNull();
  });
});

describe("Limitation de débit", () => {
  it("refuse au-delà du quota", async () => {
    const key = `test:${Math.random()}`;
    const results = [];
    for (let i = 0; i < 4; i++) results.push(await rateLimit(key, 3, 60));
    expect(results).toEqual([true, true, true, false]);
  });
});
