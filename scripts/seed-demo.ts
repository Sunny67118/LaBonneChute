/**
 * Jeux de démonstration (chantier O) — données 100 % fictives, étiquetées « démo » :
 *   npm run seed:demo         → migrations + jeu de base (comptes vendeur/acheteur/mixte/admin, lots, flux de base)
 *   npm run seed:demo-large   → idem + jeu étendu (55 entreprises, connecte@demo, 48 flux sur 24 mois, ~1 150 lots
 *                               historiques, ~700 ventes, 80 lots en ligne, besoins, modèle entraîné, alertes)
 * Base locale PGlite par défaut (.data/), ou DATABASE_URL. Idempotent : chaque jeu n'est ajouté qu'une fois.
 */
import "./env";
import { getDb, migrate } from "../src/server/db";
import { seed } from "../src/server/seed";

async function main() {
  const large = process.argv.includes("--large");
  process.env.AUTO_SEED = "false";
  const t0 = Date.now();
  const db = await getDb();
  await migrate(db);
  const n = await db.one<{ n: number }>("select count(*)::int as n from organizations");
  if (!n?.n) await seed(db);
  const { seedExtraIfMissing } = await import("../src/server/seed-extra");
  const { seedDemoSpecsIfMissing } = await import("../src/server/seed-specs");
  const { seedDemoFlowsIfMissing } = await import("../src/server/seed-flows");
  await db.tx((q) => seedExtraIfMissing(q));
  await db.tx((q) => seedDemoSpecsIfMissing(q));
  await db.tx((q) => seedDemoFlowsIfMissing(q));
  console.log(`Jeu de base prêt (${((Date.now() - t0) / 1000).toFixed(1)} s).`);
  if (large) {
    const { seedDemoLarge } = await import("../src/server/seed-demo-large");
    const r = await db.tx((q) => seedDemoLarge(q));
    console.log(r ? `Jeu étendu ajouté : ${JSON.stringify(r)}` : "Jeu étendu déjà présent : rien à faire.");
  }
  console.log(`Terminé en ${((Date.now() - t0) / 1000).toFixed(1)} s. Comptes : vendeur@demo, acheteur@demo, mixte@demo, connecte@demo (jeu étendu), admin@demo — mot de passe demo1234.`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
