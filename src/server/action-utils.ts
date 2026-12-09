import "server-only";
import { redirect, unstable_rethrow } from "next/navigation";
import { ZodError } from "zod";
import { log } from "./log";
import { TransitionError } from "@/lib/lot-status";
import { UserError } from "@/lib/errors";

/** Exécute une action de formulaire ; en cas d'erreur métier, redirige avec ?erreur=… (message en français). */
export async function runAction(backTo: string, fn: () => Promise<string | void>) {
  let target: string | void;
  try {
    target = await fn();
  } catch (e) {
    unstable_rethrow(e);
    const msg = toMessage(e);
    const sep = backTo.includes("?") ? "&" : "?";
    redirect(`${backTo}${sep}erreur=${encodeURIComponent(msg)}`);
  }
  if (target) redirect(target);
}

export function toMessage(e: unknown): string {
  if (e instanceof ZodError) return e.issues.map((i) => `${i.path.join(".") || "champ"} : ${i.message}`).join(" ; ");
  if (e instanceof TransitionError) return "Cette action n'est plus possible dans l'état actuel.";
  if (e instanceof Error) {
    if (e instanceof UserError) return e.message;
    if (/duplicate key|unique constraint|violates unique/i.test(e.message)) return "Cet élément existe déjà (doublon).";
    if (/[éèàç]/.test(e.message)) return e.message;
    log.error("action.unexpected", { error: e.message });
    return "Une erreur inattendue est survenue. Réessayez ou contactez l'équipe.";
  }
  return "Erreur inconnue";
}

export const withOk = (path: string, msg: string) => `${path}${path.includes("?") ? "&" : "?"}ok=${encodeURIComponent(msg)}`;

export const str = (fd: FormData, k: string) => {
  const v = fd.get(k);
  return typeof v === "string" ? v.trim() : "";
};
