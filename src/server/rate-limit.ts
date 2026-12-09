import "server-only";
import { getDb } from "./db";

/**
 * Limitation de débit simple, persistée en base (fonctionne sur plusieurs instances serverless).
 * Fenêtre fixe : `limit` requêtes par `windowSeconds` pour une clé donnée (IP, clé API, e-mail…).
 */
export async function rateLimit(key: string, limit: number, windowSeconds: number): Promise<boolean> {
  const db = await getDb();
  const r = await db.one<{ count: number }>(
    `insert into rate_limits(key, count, window_start) values ($1, 1, now())
     on conflict (key) do update set
       count = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then 1 else rate_limits.count + 1 end,
       window_start = case when rate_limits.window_start < now() - ($2 || ' seconds')::interval then now() else rate_limits.window_start end
     returning count`,
    [key, String(windowSeconds)],
  );
  return (r?.count ?? 0) <= limit;
}
