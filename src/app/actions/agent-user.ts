"use server";
import { revalidatePath } from "next/cache";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { runAction, withOk } from "@/server/action-utils";

/** Préférence utilisateur : conseils proactifs de Chuti (bulles de suggestion). Le bouton de Chuti reste disponible. */
export async function setAgentTipsAction(fd: FormData) {
  await runAction("/app/compte", async () => {
    const ctx = await requireUser();
    const on = fd.get("agent_tips") === "on";
    await (await getDb()).query("update users set agent_tips = $2 where id = $1", [ctx.user.id, on]);
    revalidatePath("/app/compte");
    return withOk("/app/compte", on ? "Conseils de Chuti activés." : "Conseils de Chuti désactivés.");
  });
}
