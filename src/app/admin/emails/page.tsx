import { getDb } from "@/server/db";
import { Alert, Card, PageHeader } from "@/components/ui";
import { dateFr } from "@/lib/format";

/** Boîte d'envoi : en mode dégradé (sans Resend), c'est ici qu'on lit les e-mails (dont les liens magiques). */
export default async function Page() {
  const rows = await (await getDb()).query<{ id: string; to_email: string; subject: string; html: string; provider: string; status: string; created_at: string }>("select * from email_outbox order by created_at desc limit 50");
  return (
    <div className="flex flex-col gap-3">
      <PageHeader title="E-mails envoyés" subtitle="50 derniers." />
      {!process.env.RESEND_API_KEY && <Alert>Mode dégradé : aucun e-mail n&apos;est réellement envoyé (pas de clé Resend). Ils sont listés ici.</Alert>}
      {rows.map((r) => (
        <Card key={r.id} className="p-4">
          <details>
            <summary className="cursor-pointer"><strong>{r.subject}</strong> → {r.to_email} <span className="text-xs text-muted">— {dateFr(r.created_at, true)} — {r.provider}/{r.status}</span></summary>
            <iframe title={r.subject} srcDoc={r.html} sandbox="" className="mt-2 h-80 w-full rounded border border-border bg-white" />
            <p className="mt-1 break-all text-xs text-muted">{r.html.match(/href="([^"]+)"/)?.[1]}</p>
          </details>
        </Card>
      ))}
    </div>
  );
}
