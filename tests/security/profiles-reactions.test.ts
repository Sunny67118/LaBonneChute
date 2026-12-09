import { beforeAll, describe, expect, it } from "vitest";
import { getDb, migrate, type Db } from "@/server/db";
import { getPublicProfile } from "@/server/profiles";
import { threadReactions, toggleReaction } from "@/server/reactions";
import { isAllowedReaction } from "@/lib/reactions";

let db: Db;
let seller: string, buyer: string, outsider: string;
let sellerUser: string, buyerUser: string, outsiderUser: string;
let messageId: string, lotId: string;

const org = async (name: string, siret: string | null = null) =>
  (await db.one<{ id: string }>(
    `insert into organizations(name, lat, lng, can_sell, can_buy, address, city, siret, email, phone)
     values ($1, 48.5812345, 7.7512345, true, true, '12 rue Secrète', 'Testville', $2, 'contact@exemple.test', '0612345678') returning id`,
    [name, siret],
  ))!.id;
const user = async (email: string) => (await db.one<{ id: string }>("insert into users(email, full_name) values ($1, 'Test') returning id", [email]))!.id;

beforeAll(async () => {
  db = await getDb();
  await migrate(db);
  const tag = Math.random().toString(36).slice(2, 8);
  [seller, buyer, outsider] = [await org(`Vendeur ${tag}`, `9${Date.now()}`.slice(0, 14)), await org(`Acheteur ${tag}`), await org(`Tiers ${tag}`)];
  [sellerUser, buyerUser, outsiderUser] = [await user(`v-${tag}@exemple.test`), await user(`a-${tag}@exemple.test`), await user(`t-${tag}@exemple.test`)];
  lotId = (await db.one<{ id: string }>(
    `insert into lots(reference, seller_org_id, title, material, form, condition, estimated_weight_kg, price_per_t_cents, total_price_cents, lat, lng, status)
     values ($1, $2, 'Lot test', 'acier', 'tôle', 'chute_propre', 500, 20000, 10000, 48.58, 7.75, 'publie') returning id`,
    [`T-${tag}`, seller],
  ))!.id;
  messageId = (await db.one<{ id: string }>(
    "insert into messages(lot_id, thread_buyer_org_id, sender_org_id, sender_user_id, body) values ($1,$2,$2,$3,'Bonjour') returning id",
    [lotId, buyer, buyerUser],
  ))!.id;
});

describe("Profil public d'une organisation", () => {
  it("n'expose jamais adresse, e-mail, téléphone, SIRET ni coordonnées GPS", async () => {
    const p = await getPublicProfile(seller);
    expect(p).not.toBeNull();
    const json = JSON.stringify(p);
    const siret = (await db.one<{ siret: string }>("select siret from organizations where id = $1", [seller]))!.siret;
    for (const secret of ["12 rue Secrète", "contact@exemple.test", "0612345678", siret, "48.58", "7.75"]) expect(json).not.toContain(secret);
    expect(Object.keys(p!)).not.toEqual(expect.arrayContaining(["address"]));
    expect(p!.city).toBe("Testville");
  });
  it("refuse un identifiant mal formé", async () => {
    expect(await getPublicProfile("1 or 1=1")).toBeNull();
  });
});

describe("Réactions emoji", () => {
  it("liste blanche : refuse texte libre, HTML et emoji hors liste", () => {
    expect(isAllowedReaction("👍")).toBe(true);
    for (const v of ["<b>x</b>", "ok", "👍👍", "🦄", "", null, 42, "👍<script>"]) expect(isAllowedReaction(v)).toBe(false);
  });
  it("bascule : ajout puis retrait, une seule réaction identique par utilisateur", async () => {
    const ctx = { userId: buyerUser, orgId: buyer };
    expect((await toggleReaction(ctx, messageId, "👍")).added).toBe(true);
    await toggleReaction({ userId: sellerUser, orgId: seller }, messageId, "👍");
    await toggleReaction(ctx, messageId, "✅");
    let r = (await threadReactions(ctx, lotId, buyer))[messageId]!;
    expect(r.find((x) => x.emoji === "👍")).toMatchObject({ count: 2, mine: true });
    expect(r.find((x) => x.emoji === "✅")).toMatchObject({ count: 1, mine: true });
    // L'insertion directe d'un doublon est rejetée par la contrainte d'unicité.
    await expect(db.query("insert into message_reactions(message_id, user_id, organization_id, emoji) values ($1,$2,$3,'👍')", [messageId, buyerUser, buyer])).rejects.toThrow();
    expect((await toggleReaction(ctx, messageId, "👍")).added).toBe(false);
    r = (await threadReactions(ctx, lotId, buyer))[messageId]!;
    expect(r.find((x) => x.emoji === "👍")).toMatchObject({ count: 1, mine: false });
  });
  it("refuse un non-participant (écriture et lecture)", async () => {
    const ctx = { userId: outsiderUser, orgId: outsider };
    await expect(toggleReaction(ctx, messageId, "👍")).rejects.toThrow(/introuvable/);
    expect(await threadReactions(ctx, lotId, buyer)).toEqual({});
  });
  it("refuse une valeur hors liste même pour un participant", async () => {
    await expect(toggleReaction({ userId: buyerUser, orgId: buyer }, messageId, "<img src=x>")).rejects.toThrow(/non autorisée/);
  });
});
