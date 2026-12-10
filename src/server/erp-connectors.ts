import "server-only";
import { z } from "zod";
import { getDb } from "./db";

export const ERP_STATUS_LABELS = { en_preparation: "En préparation", pilote: "En pilote", disponible: "Disponible" } as const;
export type ErpStatus = keyof typeof ERP_STATUS_LABELS;

export interface ErpConnector {
  code: string;
  name: string;
  status: ErpStatus;
  note: string | null;
}

export async function listErpConnectors(): Promise<ErpConnector[]> {
  const db = await getDb();
  return db.query<ErpConnector>("select code, name, status, note from erp_connectors_status order by position, name");
}

export const InterestSchema = z.object({
  connector: z.string().trim().min(2).max(40),
  email: z.email().max(200),
  company: z.string().trim().max(120).optional().default(""),
  consent: z.literal("on", { message: "Cochez la case de consentement pour être prévenu." }),
});

/** Inscription « Être prévenu » (idempotente par connecteur et e-mail). */
export async function registerErpInterest(input: z.infer<typeof InterestSchema>) {
  const db = await getDb();
  const c = await db.one("select 1 from erp_connectors_status where code = $1", [input.connector]);
  if (!c) throw new Error("Connecteur inconnu");
  await db.query(
    `insert into erp_interest(connector, email, company, consent_at) values ($1, lower($2), nullif($3, ''), now())
     on conflict (connector, email) do update set company = coalesce(excluded.company, erp_interest.company), consent_at = now()`,
    [input.connector, input.email, input.company],
  );
}

export const StatusSchema = z.object({ code: z.string().min(2).max(40), status: z.enum(["en_preparation", "pilote", "disponible"]), note: z.string().trim().max(200).optional() });

export async function setErpStatus(input: z.infer<typeof StatusSchema>) {
  const db = await getDb();
  await db.query("update erp_connectors_status set status = $2, note = nullif($3, ''), updated_at = now() where code = $1", [input.code, input.status, input.note ?? ""]);
}
