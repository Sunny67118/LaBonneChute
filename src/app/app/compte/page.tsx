import Link from "next/link";
import { canonicalUrl, qrSvg as makeQr } from "@/server/qr";
import { cookies } from "next/headers";
import clsx from "clsx";
import { BadgeCheck, CreditCard, Download, MapPin, Palette, Printer, ShoppingCart, Store, Trash2, Users } from "lucide-react";
import { ThemePicker } from "@/components/theme-picker";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { isStripeEnabled } from "@/server/stripe";
import { Alert, Badge, Button, ButtonLink, Card, Field, Flash, Input, PageHeader } from "@/components/ui";
import { setAgentTipsAction } from "@/app/actions/agent-user";
import { ChutiAvatar } from "@/components/chuti/chuti-avatar";
import { connectStripeAction, deleteAccountAction, inviteMemberAction, updateOrgAction } from "@/app/actions/misc";

export const metadata = { title: "Compte et organisation" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const org = ctx.org;
  const db = await getDb();
  const members = await db.query<{ email: string; full_name: string | null; role: string }>("select u.email, u.full_name, m.role from memberships m join users u on u.id = m.user_id where m.organization_id = $1", [org.id]);
  const themeCookie = (await cookies()).get("lbc_theme")?.value;
  const theme = themeCookie === "dark" || themeCookie === "system" ? themeCookie : "light";
  const tips = await db.one<{ agent_tips: boolean }>("select agent_tips from users where id = $1", [ctx.user.id]);
  const qrSvg = await makeQr(canonicalUrl("/app/vendre/declarer"), 180);
  return (
    <div className="grid gap-6 lg:grid-cols-2">
      <div className="lg:col-span-2"><PageHeader eyebrow="Commun" title="Compte et organisation" subtitle={org.name} /><Flash sp={sp} />{sp.connect === "simule" && <Alert tone="green">Compte de paiement activé (simulation sans Stripe).</Alert>}</div>
      <Card>
        <h2 className="mb-3 flex flex-wrap items-center gap-2 font-display text-lg font-semibold">Organisation <Badge tone={org.verification_status === "verified" ? "green" : "warning"}>{org.verification_status === "verified" ? <><BadgeCheck aria-hidden className="h-3.5 w-3.5" /> vérifiée</> : "vérification en cours"}</Badge></h2>
        <form action={updateOrgAction} className="flex flex-col gap-3">
          <Field label="Raison sociale" htmlFor="n"><Input id="n" name="name" defaultValue={org.name} /></Field>
          <Field label="SIRET" htmlFor="s"><Input id="s" value={org.siret ?? ""} disabled /></Field>
          <Field label="Adresse (lieu d'enlèvement)" htmlFor="a" hint={<span className="inline-flex items-center gap-1"><MapPin aria-hidden className="h-3 w-3" />{org.lat == null ? "Non géolocalisée : complétez l'adresse" : `Géolocalisée (${org.lat.toFixed(3)}, ${org.lng?.toFixed(3)})`}</span>}><Input id="a" name="address" defaultValue={org.address ?? ""} /></Field>
          <Field label="E-mail de contact (visible après paiement)" htmlFor="e"><Input id="e" name="email" type="email" defaultValue={org.email ?? ""} /></Field>
          <Field label="Téléphone (visible après paiement)" htmlFor="t"><Input id="t" name="phone" defaultValue={org.phone ?? ""} /></Field>
          <fieldset className="grid gap-2 sm:grid-cols-2">
            <legend className="mb-1 text-sm font-semibold">Espaces activés</legend>
            {([["can_sell", "Vendre", "Déclarer et vendre vos chutes", Store, org.can_sell, "has-[:checked]:border-accent-sell has-[:checked]:bg-accent-sell/10"], ["can_buy", "Acheter", "Trouver de la matière proche", ShoppingCart, org.can_buy, "has-[:checked]:border-accent-buy has-[:checked]:bg-accent-buy/10"]] as const).map(([name, label, hint, Icon, on, cls]) => (
              <label key={name} className={clsx("flex cursor-pointer items-start gap-3 rounded-xl border border-line p-3 transition-colors", cls)}>
                <input type="checkbox" name={name} defaultChecked={on} className="mt-1 h-4 w-4 accent-[var(--accent)]" />
                <span><span className="flex items-center gap-1.5 font-semibold"><Icon aria-hidden className="h-4 w-4" /> {label}</span><span className="text-xs text-text-2">{hint}</span></span>
              </label>
            ))}
          </fieldset>
          <Button type="submit" variant="secondary" disabled={ctx.role !== "owner"}>Enregistrer</Button>
        </form>
      </Card>
      <div className="flex flex-col gap-6">
        <Card>
          <h2 className="mb-3 flex items-center gap-2 font-display font-semibold"><Palette aria-hidden className="h-5 w-5 text-accent" /> Apparence</h2>
          <ThemePicker current={theme} />
          <p className="mt-2 text-xs text-text-3">« Système » suit le réglage clair / sombre de votre appareil. Le contraste renforcé est respecté automatiquement.</p>
        </Card>
        <Card>
          <h2 className="mb-3 flex items-center gap-2 font-display font-semibold"><ChutiAvatar size={22} decorative /> Chuti, l&apos;assistant IA</h2>
          <form action={setAgentTipsAction} className="flex flex-wrap items-center gap-3">
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" name="agent_tips" defaultChecked={tips?.agent_tips ?? true} className="h-4 w-4 accent-[var(--accent)]" /> Recevoir les conseils proactifs de Chuti</label>
            <Button variant="secondary">Enregistrer</Button>
          </form>
          <p className="mt-2 text-xs text-text-3">Le bouton de Chuti reste disponible. <Link href="/aide/chuti" className="underline">Vos données et Chuti</Link> (historique, suppression).</p>
        </Card>
        {org.can_sell && (
          <Card>
            <h2 id="paiements" className="mb-2 flex scroll-mt-24 items-center gap-2 font-display font-semibold"><CreditCard aria-hidden className="h-5 w-5 text-accent" /> Compte de paiement (pour être payé)</h2>
            {org.stripe_onboarded ? (
              <p className="flex items-center gap-2 text-sm text-success"><BadgeCheck aria-hidden className="h-4 w-4" /> Actif {org.stripe_account_id?.startsWith("acct_simule") && <Badge tone="warning">simulé</Badge>}</p>
            ) : (
              <>
                <p className="mb-3 text-sm text-text-2">Identité et coordonnées bancaires vérifiées par Stripe (prestataire de paiement agréé). La Bonne Chute ne détient jamais vos fonds.</p>
                <form action={connectStripeAction}><Button>{isStripeEnabled() ? "Activer mon compte de paiement" : "Activer (simulation)"}</Button></form>
              </>
            )}
          </Card>
        )}
        {org.can_sell && qrSvg && (
          <Card>
            <h2 className="mb-2 font-display font-semibold">QR code de l&apos;atelier</h2>
            <p className="mb-3 text-sm text-text-2">Imprimez-le et collez-le près de la benne : un scan ouvre la page « Déclarer » ; chacun se connecte avec son propre compte (le QR ne contient aucun accès).</p>
            <div className="flex flex-wrap items-center gap-4">
              <div className="rounded-lg bg-white p-2" dangerouslySetInnerHTML={{ __html: qrSvg }} />
              <div className="flex flex-col gap-2">
                <ButtonLink href={`/app/vendre/qr`} variant="secondary" target="_blank"><Printer aria-hidden className="h-4 w-4" /> Version imprimable</ButtonLink>
              </div>
            </div>
          </Card>
        )}
        <Card>
          <h2 className="mb-2 flex items-center gap-2 font-display font-semibold"><Users aria-hidden className="h-5 w-5 text-accent" /> Membres</h2>
          <ul className="mb-3 flex flex-col divide-y divide-line text-sm">{members.map((m) => <li key={m.email} className="flex flex-wrap items-center gap-2 py-2"><span className="grid h-8 w-8 place-items-center rounded-full bg-bg-3 text-xs font-bold">{(m.full_name ?? m.email).slice(0, 2).toUpperCase()}</span><span className="flex-1"><span className="block font-medium">{m.full_name ?? m.email}</span><span className="text-xs text-text-3">{m.email}</span></span><Badge>{m.role === "owner" ? "propriétaire" : "membre"}</Badge></li>)}</ul>
          {ctx.role === "owner" && (
            <form action={inviteMemberAction} className="flex gap-2"><label htmlFor="inv" className="sr-only">E-mail</label><Input id="inv" name="email" type="email" placeholder="collegue@entreprise.fr" required /><Button variant="secondary">Inviter</Button></form>
          )}
        </Card>
        <Card>
          <h2 className="mb-2 font-display font-semibold">Mes données (RGPD)</h2>
          <ButtonLink href="/api/rgpd/export" variant="secondary"><Download aria-hidden className="h-4 w-4" /> Exporter mes données (JSON)</ButtonLink>
          <details className="mt-3">
            <summary className="flex cursor-pointer items-center gap-1.5 text-sm text-danger"><Trash2 aria-hidden className="h-4 w-4" /> Supprimer mon compte</summary>
            <form action={deleteAccountAction} className="mt-2 flex flex-col gap-2">
              <p className="text-xs text-text-2">Les documents légaux (factures, registre) sont conservés pendant les durées légales.</p>
              <Field label="Tapez SUPPRIMER" htmlFor="del"><Input id="del" name="confirm" /></Field>
              <Button variant="danger">Supprimer définitivement</Button>
            </form>
          </details>
        </Card>
      </div>
    </div>
  );
}
