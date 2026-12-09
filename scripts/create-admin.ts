/**
 * Crée (ou promeut) un administrateur avec un mot de passe généré aléatoirement.
 *   npm run create-admin -- admin@votre-domaine.fr "Prénom Nom"
 * Le mot de passe est affiché UNE seule fois dans le terminal ; il n'est jamais écrit sur disque.
 * L'administrateur devra activer la double authentification (TOTP) à sa première connexion.
 */
import "./env";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import { getDb, migrate } from "../src/server/db";

async function main() {
  const email = (process.argv[2] ?? "").trim().toLowerCase();
  const name = (process.argv[3] ?? "Administrateur").trim();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)) throw new Error("Usage : npm run create-admin -- <email> [\"Nom\"]");
  process.env.AUTO_SEED = "false";
  const db = await getDb();
  await migrate(db);
  const password = randomBytes(18).toString("base64url");
  const hash = await bcrypt.hash(password, 12);
  await db.query(
    `insert into users(email, password_hash, full_name, is_admin) values ($1,$2,$3,true)
     on conflict (email) do update set password_hash = excluded.password_hash, is_admin = true`,
    [email, hash, name],
  );
  await db.query("delete from sessions where user_id = (select id from users where email = $1)", [email]);
  console.log(`Administrateur prêt : ${email}`);
  console.log(`Mot de passe (affiché une seule fois, à changer après connexion) : ${password}`);
  process.exit(0);
}
main().catch((e) => {
  console.error(e instanceof Error ? e.message : e);
  process.exit(1);
});
