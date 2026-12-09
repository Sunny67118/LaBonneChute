"use server";
import { getDb } from "@/server/db";
import { requireOrg } from "@/server/auth";
import { runAction, str } from "@/server/action-utils";
import { maskContacts } from "@/lib/moderation";
import { notify } from "@/server/notify";
import { BusinessError } from "@/server/transactions";
import { rateLimit } from "@/server/rate-limit";

/** Message par lot, fil vendeur ↔ un acheteur. Coordonnées masquées tant qu'aucun paiement n'a eu lieu. */
export async function sendMessageAction(fd: FormData) {
  const ctx = await requireOrg();
  const lotId = str(fd, "lot_id");
  const back = str(fd, "back") || "/";
  await runAction(back, async () => {
    const body = str(fd, "body").slice(0, 2000);
    if (!body) throw new BusinessError("Message vide.");
    if (!(await rateLimit(`msg:${ctx.org.id}`, 60, 3600))) throw new BusinessError("Trop de messages, réessayez plus tard.");
    const db = await getDb();
    const lot = await db.one<{ seller_org_id: string; title: string }>("select seller_org_id, title from lots where id = $1", [lotId]);
    if (!lot) throw new BusinessError("Lot introuvable.");
    const isSeller = lot.seller_org_id === ctx.org.id;
    const buyerOrg = isSeller ? str(fd, "buyer_org_id") : ctx.org.id;
    if (!buyerOrg || buyerOrg === lot.seller_org_id) throw new BusinessError("Destinataire invalide.");
    const paid = await db.one("select 1 from transactions where lot_id = $1 and buyer_org_id = $2 and paid_at is not null", [lotId, buyerOrg]);
    const m = paid ? { text: body, masked: false } : maskContacts(body);
    await db.query("insert into messages(lot_id, thread_buyer_org_id, sender_org_id, sender_user_id, body, original_body, masked, flagged) values ($1,$2,$3,$4,$5,$6,$7,$7)", [
      lotId, buyerOrg, ctx.org.id, ctx.user.id, m.text, m.masked ? body : null, m.masked,
    ]);
    await notify(isSeller ? buyerOrg : lot.seller_org_id, { kind: "message", title: `Nouveau message — ${lot.title}`, body: m.text.slice(0, 200), link: isSeller ? `/catalogue/${lotId}` : `/app/vendre/lots/${lotId}?fil=${buyerOrg}` });
    return back;
  });
}
