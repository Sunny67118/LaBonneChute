/**
 * Outils base de données :
 *   npm run db:migrate   → applique les migrations SQL (/supabase/migrations)
 *   npm run db:seed      → insère les données de démonstration (base vide)
 *   npm run db:reset     → (PGlite local uniquement) efface .data/ puis migre + seed
 */
import "./env";
import { rmSync } from "node:fs";
import { getDb, migrate } from "../src/server/db";
import { seed } from "../src/server/seed";

async function main() {
  const cmd = process.argv[2];
  if (cmd === "reset") {
    if (process.env.DATABASE_URL) throw new Error("db:reset est réservé à la base locale PGlite. Sur Supabase : supabase db reset.");
    rmSync(".data", { recursive: true, force: true });
  }
  process.env.AUTO_SEED = "false";
  const db = await getDb();
  await migrate(db);
  if (cmd === "seed" || cmd === "reset") {
    const n = await db.one<{ n: number }>("select count(*)::int as n from organizations");
    if (n && n.n > 0) console.log("Base déjà peuplée : seed ignoré (utilisez db:reset en local).");
    else {
      await seed(db);
      console.log("Données de démonstration insérées. Comptes : vendeur@demo / acheteur@demo / mixte@demo / admin@demo — mot de passe demo1234");
    }
    const { seedExtraIfMissing } = await import("../src/server/seed-extra");
    if (await db.tx((q) => seedExtraIfMissing(q))) console.log("Complément de démonstration ajouté (entreprises, lots, ventes, avis, conversations).");
  }
  console.log("OK");
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
