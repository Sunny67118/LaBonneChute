import QRCode from "qrcode";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { isStripeEnabled } from "@/server/stripe";
import { Alert, Badge, Button, ButtonLink, Card, Field, Flash, Input, PageHeader } from "@/components/ui";
import { connectStripeAction, deleteAccountAction, inviteMemberAction, regenerateQrAction, updateOrgAction } from "@/app/actions/misc";

export const metadata = { title: "Paramètres" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const db = await getDb();
  const members = await db.query<{ email: string; full_name: string | null; role: string }>("select u.email, u.full_name, m.role from memberships m join users u on u.id = m.user_id where m.organization_id = $1", [org.id]);
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";
  const qrUrl = `${appUrl}/declarer/qr/${org.qr_token}`;
  const qrSvg = org.qr_token ? await QRCode.toString(qrUrl, { type: "svg", margin: 1, width: 180 }) : null;
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2"><PageHeader title="Paramètres" subtitle={org.name} /><Flash sp={sp} />{sp.connect === "simule" && <Alert tone="green">Compte de paiement activé (simulation sans Stripe).</Alert>}</div>
      <Card>
        <h2 className="mb-3 font-bold">Organisation <Badge tone={org.verification_status === "verified" ? "green" : "orange"}>{org.verification_status === "verified" ? "✓ vérifiée" : "vérification en cours"}</Badge></h2>
        <form action={updateOrgAction} className="flex flex-col gap-3">
          <Field label="Raison sociale" htmlFor="n"><Input id="n" name="name" defaultValue={org.name} /></Field>
          <Field label="SIRET" htmlFor="s"><Input id="s" value={org.siret ?? ""} disabled /></Field>
          <Field label="Adresse (lieu d'enlèvement)" htmlFor="a" hint={org.lat == null ? "⚠ Non géolocalisée" : `Géolocalisée (${org.lat.toFixed(3)}, ${org.lng?.toFixed(3)})`}><Input id="a" name="address" defaultValue={org.address ?? ""} /></Field>
          <Field label="E-mail de contact (visible après paiement)" htmlFor="e"><Input id="e" name="email" type="email" defaultValue={org.email ?? ""} /></Field>
          <Field label="Téléphone (visible après paiement)" htmlFor="t"><Input id="t" name="phone" defaultValue={org.phone ?? ""} /></Field>
          <label className="flex items-center gap-2"><input type="checkbox" name="can_sell" defaultChecked={org.can_sell} className="h-5 w-5" /> Profil vendeur</label>
          <label className="flex items-center gap-2"><input type="checkbox" name="can_buy" defaultChecked={org.can_buy} className="h-5 w-5" /> Profil acheteur</label>
          <Button type="submit" variant="secondary" disabled={ctx.role !== "owner"}>Enregistrer</Button>
        </form>
      </Card>
      <div className="flex flex-col gap-6">
        {org.can_sell && (
          <Card>
            <h2 className="mb-2 font-bold">Compte de paiement (pour être payé)</h2>
            {org.stripe_onboarded ? (
              <p className="text-sm text-green">✓ Actif {org.stripe_account_id?.startsWith("acct_simule") && <Badge tone="orange">simulé</Badge>}</p>
            ) : (
              <>
                <p className="mb-3 text-sm text-muted">Identité et coordonnées bancaires vérifiées par Stripe (prestataire de paiement agréé). La Bonne Chute ne détient jamais vos fonds.</p>
                <form action={connectStripeAction}><Button>{isStripeEnabled() ? "Activer mon compte de paiement" : "Activer (simulation)"}</Button></form>
              </>
            )}
          </Card>
        )}
        {org.can_sell && qrSvg && (
          <Card>
            <h2 className="mb-2 font-bold">QR code de l&apos;atelier</h2>
            <p className="mb-3 text-sm text-muted">Imprimez-le et collez-le près de la benne : un scan ouvre directement la déclaration pour cet atelier.</p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <div className="flex flex-col gap-2">
                <ButtonLink href={`/app/vendre/qr`} variant="secondary" target="_blank">🖨 Version imprimable</ButtonLink>
                <form action={regenerateQrAction}><Button variant="ghost">Régénérer</Button></form>
              </div>
            </div>
          </Card>
        )}
        <Card>
          <h2 className="mb-2 font-bold">Membres</h2>
          <ul className="mb-3 text-sm">{members.map((m) => <li key={m.email}>{m.full_name ?? m.email} — {m.email} <Badge>{m.role === "owner" ? "propriétaire" : "membre"}</Badge></li>)}</ul>
          {ctx.role === "owner" && (
            <form action={inviteMemberAction} className="flex gap-2"><label htmlFor="inv" className="sr-only">E-mail</label><Input id="inv" name="email" type="email" placeholder="collegue@entreprise.fr" required /><Button variant="secondary">Inviter</Button></form>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-bold">Mes données (RGPD)</h2>
          <ButtonLink href="/api/rgpd/export" variant="secondary">Exporter mes données (JSON)</ButtonLink>
          <details className="mt-3">
            <summary className="cursor-pointer text-sm text-danger">Supprimer mon compte</summary>
            <form action={deleteAccountAction} className="mt-2 flex flex-col gap-2">
              <p className="text-xs text-muted">Les documents légaux (factures, registre) sont conservés pendant les durées légales.</p>
              <Field label="Tapez SUPPRIMER" htmlFor="del"><Input id="del" name="confirm" /></Field>
              <Button variant="danger">Supprimer définitivement</Button>
            </form>
          </details>
        </Card>
      </div>
    </div>
  );
}
