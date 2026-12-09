import { redirect } from "next/navigation";
import { getDb } from "@/server/db";
import { getCtx, setActiveOrg } from "@/server/auth";
import { Alert, Button, Card, Field, Input } from "@/components/ui";
import { magicLinkAction } from "../../../actions/auth";

/**
 * QR code imprimable d'atelier : ouvre directement la déclaration pour cet atelier.
 * Connecté et membre → page de déclaration (organisation présélectionnée).
 * Sinon → lien magique par e-mail en un champ (pas de session sans authentification, voir DECISIONS.md).
 */
export default async function Page({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const db = await getDb();
  const org = await db.one<{ id: string; name: string }>("select id, name from organizations where qr_token = $1 and status = 'active'", [token]);
  if (!org) return <Alert tone="red">QR code inconnu ou désactivé.</Alert>;
  const ctx = await getCtx();
  if (ctx && ctx.orgs.some((o) => o.id === org.id)) {
    await setActiveOrg(org.id);
    redirect("/declarer");
  }
  return (
    <div className="mx-auto max-w-md">
      <h1 className="text-2xl font-bold">📷 Déclarer une chute</h1>
      <p className="mt-1 text-muted">Atelier : <strong>{org.name}</strong></p>
      <Card className="mt-4">
        <form action={magicLinkAction} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={`/declarer/qr/${token}`} />
          <Field label="Votre e-mail (vous recevrez un lien de connexion)" htmlFor="e"><Input id="e" name="email" type="email" required autoComplete="email" /></Field>
          <Button type="submit">Recevoir mon lien</Button>
        </form>
      </Card>
    </div>
  );
}
