/** Logs structurés JSON (une ligne par événement), lisibles par Vercel / tout collecteur. Masquage automatique (src/lib/redact.ts). */
import { redact } from "@/lib/redact";
type Level = "info" | "warn" | "error";
function write(level: Level, event: string, data?: Record<string, unknown>) {
  const line = JSON.stringify({ ts: new Date().toISOString(), level, event, ...(data ? (redact(data) as Record<string, unknown>) : {}) });
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else if (process.env.NODE_ENV !== "test") console.log(line);
}
export const log = {
  info: (e: string, d?: Record<string, unknown>) => write("info", e, d),
  warn: (e: string, d?: Record<string, unknown>) => write("warn", e, d),
  error: (e: string, d?: Record<string, unknown>) => write("error", e, d),
};
