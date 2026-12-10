import "server-only";
import { readdirSync, readFileSync, mkdirSync } from "node:fs";
import path from "node:path";
import { isDemoMode } from "@/lib/demo";

/**
 * Accès base de données.
 * - DATABASE_URL défini  → PostgreSQL (Supabase) via node-postgres.
 * - sinon                → PGlite (Postgres embarqué, fichier .data/pglite) : aucune installation requise.
 * Les migrations SQL de /supabase/migrations sont la source de vérité du schéma.
 */

export type Row = Record<string, unknown>;

export interface BaseQueryable {
  query<T = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}

export interface Queryable extends BaseQueryable {
  one<T = Row>(sql: string, params?: unknown[]): Promise<T | null>;
}

export interface Db extends Queryable {
  tx<T>(fn: (q: Queryable) => Promise<T>): Promise<T>;
  exec(sql: string): Promise<void>;
  driver: "pg" | "pglite";
}

type Global = typeof globalThis & { __lbcDb?: Promise<Db> };
const g = globalThis as Global;

function withOne(q: BaseQueryable): Queryable {
  return Object.assign(q, {
    one: async <T = Row>(sql: string, params?: unknown[]) => {
      const rows = await q.query<T>(sql, params);
      return rows[0] ?? null;
    },
  });
}

async function createPg(url: string): Promise<Db> {
  const { Pool } = await import("pg");
  const pool = new Pool({ connectionString: url, max: Number(process.env.DATABASE_POOL_MAX ?? 5) });
  const base: BaseQueryable = {
    async query<T>(sql: string, params?: unknown[]) {
      const r = await pool.query(sql, params as unknown[]);
      return r.rows as T[];
    },
  };
  const db = withOne(base) as Db;
  db.driver = "pg";
  db.exec = async (sql) => {
    await pool.query(sql);
  };
  db.tx = async (fn) => {
    const client = await pool.connect();
    try {
      await client.query("begin");
      const q = withOne({
        async query<T>(sql: string, params?: unknown[]) {
          const r = await client.query(sql, params as unknown[]);
          return r.rows as T[];
        },
      });
      const res = await fn(q);
      await client.query("commit");
      return res;
    } catch (e) {
      await client.query("rollback");
      throw e;
    } finally {
      client.release();
    }
  };
  return db;
}

async function createPglite(dataDir: string | undefined): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dataDir) mkdirSync(dataDir, { recursive: true });
  const pg = dataDir ? new PGlite(dataDir) : new PGlite();
  await pg.waitReady;
  // PGlite est mono-connexion : on sérialise les transactions pour éviter les entrelacements.
  let chain: Promise<unknown> = Promise.resolve();
  const base: BaseQueryable = {
    async query<T>(sql: string, params?: unknown[]) {
      const r = await pg.query(sql, params as unknown[]);
      return r.rows as T[];
    },
  };
  const db = withOne(base) as Db;
  db.driver = "pglite";
  db.exec = async (sql) => {
    await pg.exec(sql);
  };
  db.tx = (fn) => {
    const run = chain.then(() =>
      pg.transaction(async (tx) => {
        const q = withOne({
          async query<T>(sql: string, params?: unknown[]) {
            const r = await tx.query(sql, params as unknown[]);
            return r.rows as T[];
          },
        });
        return fn(q);
      }),
    );
    chain = run.catch(() => undefined);
    return run as never;
  };
  return db;
}

export async function migrate(db: Db) {
  await db.exec(
    "create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())",
  );
  const dir = path.join(process.cwd(), "supabase", "migrations");
  const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
  const applied = new Set((await db.query<{ name: string }>("select name from schema_migrations")).map((r) => r.name));
  for (const f of files) {
    if (applied.has(f)) continue;
    await db.exec(readFileSync(path.join(dir, f), "utf8"));
    await db.query("insert into schema_migrations(name) values ($1)", [f]);
  }
  // Référentiels matières initiaux (chantier K) : copiés une fois, ensuite administrables.
  const { ensureSpecReferentials } = await import("./specs");
  await ensureSpecReferentials(db);
}

async function seedIfEmpty(db: Db) {
  // Le seed ne contient que des données de démonstration : rien sans DEMO_MODE.
  if (!isDemoMode()) return;
  const has = await db.one<{ n: number }>("select count(*)::int as n from organizations");
  if (!has || has.n === 0) {
    const { seed } = await import("./seed");
    await seed(db);
  }
}

async function seedExtra(db: Db) {
  if (!isDemoMode()) return;
  const { seedExtraIfMissing } = await import("./seed-extra");
  const { seedDemoSpecsIfMissing } = await import("./seed-specs");
  await db.tx(async (q) => {
    await q.query("select pg_advisory_xact_lock(724520)");
    await seedExtraIfMissing(q);
    // Fiches techniques de démonstration (chantier K) : complète aussi les bases déjà en service.
    await seedDemoSpecsIfMissing(q);
    // Flux récurrents de démonstration (chantier L) : séries synthétiques étiquetées « démo ».
    if (process.env.SEED_DEMO_FLOWS !== "false") {
      const { seedDemoFlowsIfMissing } = await import("./seed-flows");
      await seedDemoFlowsIfMissing(q);
    }
    // Jeu étendu (chantier O) : sur demande seulement (SEED_DEMO_LARGE=true), sinon via /admin/radar ou npm run seed:demo-large.
    if (process.env.SEED_DEMO_LARGE === "true") {
      const { seedDemoLarge } = await import("./seed-demo-large");
      await seedDemoLarge(q);
    }
  });
}

async function init(): Promise<Db> {
  const url = process.env.DATABASE_URL;
  if (!url) {
    const db = await createPglite(process.env.PGLITE_DIR === "memory" ? undefined : (process.env.PGLITE_DIR ?? ".data/pglite"));
    await migrate(db);
    if (process.env.AUTO_SEED !== "false") {
      await seedIfEmpty(db);
      await seedExtra(db);
    }
    return db;
  }
  const db = await createPg(url);
  // Postgres : migrations (AUTO_MIGRATE=true) et données de démo (AUTO_SEED=true) au démarrage,
  // sous verrou consultatif pour que plusieurs instances serverless ne les appliquent pas en même temps.
  if (process.env.AUTO_MIGRATE === "true" || process.env.AUTO_SEED === "true") {
    await db.tx(async (q) => {
      await q.query("select pg_advisory_xact_lock(724519)");
      if (process.env.AUTO_MIGRATE === "true") await migrate(db);
      if (process.env.AUTO_SEED === "true") await seedIfEmpty(db);
    });
    // Complément de démonstration : ajouté une fois, dans sa propre transaction (tout ou rien).
    if (process.env.AUTO_SEED === "true") await seedExtra(db);
  }
  return db;
}

export function getDb(): Promise<Db> {
  if (!g.__lbcDb) {
    g.__lbcDb = init();
    // Échec d'initialisation (réseau, migration) : on retentera à la requête suivante.
    g.__lbcDb.catch(() => {
      g.__lbcDb = undefined;
    });
  }
  return g.__lbcDb;
}

/** Réinitialise le singleton (tests). */
export function __resetDbForTests() {
  g.__lbcDb = undefined;
}
