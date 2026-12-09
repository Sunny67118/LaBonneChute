import clsx from "clsx";
import { EyeOff, Send } from "lucide-react";
import { getDb } from "@/server/db";
import { sendMessageAction } from "@/app/actions/messages";
import { Button, Textarea } from "./ui";
import { dateFr } from "@/lib/format";
import { ProfileLink } from "./profile/profile-link";
import { MessageReactions, ReactionsProvider } from "./reactions";

export async function MessageThread({ lotId, buyerOrgId, viewerOrgId, back }: { lotId: string; buyerOrgId: string; viewerOrgId: string; back: string }) {
  const db = await getDb();
  const msgs = await db.query<{ id: string; body: string; sender_org_id: string; created_at: string; masked: boolean; name: string }>(
    `select m.id, m.body, m.sender_org_id, m.created_at, m.masked, o.name from messages m join organizations o on o.id = m.sender_org_id
     where m.lot_id = $1 and m.thread_buyer_org_id = $2 order by m.created_at`,
    [lotId, buyerOrgId],
  );
  return (
    <div className="flex flex-1 flex-col gap-3">
      <ReactionsProvider lotId={lotId} buyerOrgId={buyerOrgId}>
      <ul className="flex max-h-[28rem] flex-1 flex-col gap-2 overflow-y-auto pt-12" aria-live="polite">
        {msgs.length === 0 && <li className="text-sm text-text-2">Aucun message. Posez vos questions sur la matière, l&apos;enlèvement…</li>}
        {msgs.map((m) => {
          const mine = m.sender_org_id === viewerOrgId;
          return (
            <li key={m.id} data-testid="message" className={clsx("group rise max-w-[85%] rounded-2xl px-3.5 py-2 text-sm", mine ? "self-end rounded-br-md bg-accent/15" : "self-start rounded-bl-md border border-line bg-bg-1")}>
              <p className="text-xs text-text-3">{mine ? "Vous" : <ProfileLink orgId={m.sender_org_id} name={m.name} className="font-semibold text-text-2 underline decoration-dotted underline-offset-2 hover:text-accent" />} · {dateFr(m.created_at, true)}</p>
              <p className="whitespace-pre-line">{m.body}</p>
              {m.masked && (
                <p className="mt-1 inline-flex items-center gap-1 text-[11px] text-text-3">
                  <EyeOff aria-hidden className="h-3 w-3" /> coordonnées masquées avant paiement
                </p>
              )}
              <MessageReactions messageId={m.id} align={mine ? "end" : "start"} />
            </li>
          );
        })}
      </ul>
      </ReactionsProvider>
      <form action={sendMessageAction} className="flex items-end gap-2">
        <input type="hidden" name="lot_id" value={lotId} />
        <input type="hidden" name="buyer_org_id" value={buyerOrgId} />
        <input type="hidden" name="back" value={back} />
        <label htmlFor={`msg-${buyerOrgId}`} className="sr-only">Votre message</label>
        <Textarea id={`msg-${buyerOrgId}`} name="body" required placeholder="Votre message (les coordonnées sont masquées avant paiement)" className="min-h-12 flex-1" />
        <Button type="submit" aria-label="Envoyer">
          <Send aria-hidden className="h-4 w-4" /> <span className="hidden sm:inline">Envoyer</span>
        </Button>
      </form>
    </div>
  );
}
