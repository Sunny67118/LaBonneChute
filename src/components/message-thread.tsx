import { getDb } from "@/server/db";
import { sendMessageAction } from "@/app/actions/messages";
import { Button, Textarea } from "./ui";
import { dateFr } from "@/lib/format";

export async function MessageThread({ lotId, buyerOrgId, viewerOrgId, back }: { lotId: string; buyerOrgId: string; viewerOrgId: string; back: string }) {
  const db = await getDb();
  const msgs = await db.query<{ id: string; body: string; sender_org_id: string; created_at: string; masked: boolean; name: string }>(
    `select m.id, m.body, m.sender_org_id, m.created_at, m.masked, o.name from messages m join organizations o on o.id = m.sender_org_id
     where m.lot_id = $1 and m.thread_buyer_org_id = $2 order by m.created_at`,
    [lotId, buyerOrgId],
  );
  return (
    <div className="flex flex-col gap-3">
      <ul className="flex max-h-80 flex-col gap-2 overflow-y-auto">
        {msgs.length === 0 && <li className="text-sm text-muted">Aucun message. Posez vos questions sur la matière, l&apos;enlèvement…</li>}
        {msgs.map((m) => (
          <li key={m.id} className={`max-w-[85%] rounded-lg px-3 py-2 text-sm ${m.sender_org_id === viewerOrgId ? "self-end bg-green-soft" : "self-start bg-background"}`}>
            <p className="text-xs text-muted">{m.name} — {dateFr(m.created_at, true)}</p>
            <p className="whitespace-pre-line">{m.body}</p>
          </li>
        ))}
      </ul>
      <form action={sendMessageAction} className="flex flex-col gap-2">
        <input type="hidden" name="lot_id" value={lotId} />
        <input type="hidden" name="buyer_org_id" value={buyerOrgId} />
        <input type="hidden" name="back" value={back} />
        <label htmlFor={`msg-${buyerOrgId}`} className="sr-only">Votre message</label>
        <Textarea id={`msg-${buyerOrgId}`} name="body" required placeholder="Votre message (les coordonnées sont masquées avant paiement)" className="min-h-16" />
        <Button type="submit" variant="secondary">Envoyer</Button>
      </form>
    </div>
  );
}
