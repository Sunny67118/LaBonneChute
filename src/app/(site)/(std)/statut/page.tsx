import { storageDriverLabel } from "@/server/storage";
import { getDb } from "@/server/db";
import { Card, PageHeader } from "@/components/ui";
import { isStripeEnabled } from "@/server/stripe";
import { aiStatus } from "@/server/ai";

export const metadata = { title: "État du service" };

export default async function Page() {
  let dbOk = false;
  let driver = "?";
  try {
    const db = await getDb();
    await db.query("select 1");
    dbOk = true;
    driver = db.driver === "pg" ? "PostgreSQL" : "PGlite (démo locale)";
  } catch {}
  const ai = aiStatus();
  const rows: [string, boolean, string][] = [
    ["Base de données", dbOk, driver],
    ["Paiement", isStripeEnabled(), isStripeEnabled() ? "Stripe (mode test)" : "Paiement SIMULÉ (pas de clé Stripe)"],
    ["Analyse des photos", ai.active != null, ai.active ? `${ai.active === "gemini" ? "Gemini" : "Claude"} (avec saisie manuelle en secours)` : "Saisie manuelle guidée (aucune clé IA)"],
    ["E-mails", Boolean(process.env.RESEND_API_KEY), process.env.RESEND_API_KEY ? "Resend" : "Console + journal admin"],
    ["Stockage", storageDriverLabel() !== "Disque local", storageDriverLabel()],
    ["Trackdéchets", process.env.TRACKDECHETS_MODE === "api", process.env.TRACKDECHETS_MODE ?? "désactivé"],
  ];
  return (
    <div className="max-w-2xl">
      <PageHeader title="État du service" />
      <Card>
        <ul className="divide-y divide-border">
          {rows.map(([n, ok, d]) => (
            <li key={n} className="flex items-center justify-between py-3">
              <span className="font-medium">{n}</span>
              <span className={ok ? "text-green" : "text-orange"}>{ok ? "● " : "◐ "}{d}</span>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
