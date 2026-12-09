import QRCode from "qrcode";
import { KeyRound, LogOut, MonitorSmartphone, ShieldCheck, ShieldAlert } from "lucide-react";
import { requireUser } from "@/server/auth";
import { getDb } from "@/server/db";
import { decrypt } from "@/server/crypto";
import { Alert, Badge, Button, Card, Field, Flash, Input, PageHeader, Section } from "@/components/ui";
import { otpauthUrl } from "@/lib/totp";
import { dateFr } from "@/lib/format";
import { logoutEverywhereAction } from "@/app/actions/auth";
import { changePasswordAction, confirmTotpAction, disableTotpAction, startTotpSetupAction } from "@/app/actions/security";

export const metadata = { title: "Sécurité du compte" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireUser();
  const db = await getDb();
  const [u, sessions] = await Promise.all([
    db.one<{ totp_secret_enc: string | null; totp_enabled: boolean; password_changed_at: string | null; has_password: boolean }>(
      "select totp_secret_enc, totp_enabled, password_changed_at, password_hash is not null as has_password from users where id = $1",
      [ctx.user.id],
    ),
    db.query<{ id: string; created_at: string; last_seen_at: string; user_agent: string | null }>(
      "select id, created_at, last_seen_at, user_agent from sessions where user_id = $1 and not mfa_pending and expires_at > now() order by last_seen_at desc",
      [ctx.user.id],
    ),
  ]);
  const setup = sp.totp === "setup" && !u?.totp_enabled && u?.totp_secret_enc;
  const secret = setup ? decrypt(u!.totp_secret_enc!) : null;
  const qr = secret ? await QRCode.toString(otpauthUrl(secret, ctx.user.email), { type: "svg", errorCorrectionLevel: "M", margin: 2 }) : null;
  const device = (ua: string | null) => (!ua ? "Appareil inconnu" : /iPhone|iPad/.test(ua) ? "iPhone / iPad" : /Android/.test(ua) ? "Android" : /Mac OS/.test(ua) ? "Mac" : /Windows/.test(ua) ? "Windows" : /Linux/.test(ua) ? "Linux" : "Navigateur");
  return (
    <div className="flex max-w-3xl flex-col gap-6">
      <PageHeader eyebrow="Compte" title="Sécurité du compte" subtitle="Mot de passe, double authentification et sessions ouvertes." />
      <Flash sp={sp} />
      {sp.admin && <Alert tone="red">La double authentification est obligatoire pour accéder à l&apos;administration. Activez-la ci-dessous.</Alert>}

      <Card>
        <Section title={<span className="inline-flex items-center gap-2">{u?.totp_enabled ? <ShieldCheck aria-hidden className="h-5 w-5 text-success" /> : <ShieldAlert aria-hidden className="h-5 w-5 text-warning" />} Double authentification (TOTP)</span>}>
          {u?.totp_enabled ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm"><Badge tone="green">activée</Badge> Un code de votre application vous est demandé à chaque connexion.</p>
              {!ctx.user.is_admin && <form action={disableTotpAction}><Button variant="ghost">Désactiver</Button></form>}
            </div>
          ) : setup ? (
            <div className="grid gap-4 sm:grid-cols-[auto_1fr]">
              <div className="h-44 w-44 rounded-xl bg-white p-2" aria-label="QR code de configuration" dangerouslySetInnerHTML={{ __html: qr! }} />
              <div className="flex flex-col gap-3 text-sm">
                <p>1. Scannez ce QR code avec votre application (Google Authenticator, 1Password, Authy…).</p>
                <p>Ou saisissez la clé : <code className="break-all rounded bg-bg-1 px-1.5 py-0.5 font-mono">{secret!.match(/.{1,4}/g)!.join(" ")}</code></p>
                <form action={confirmTotpAction} className="flex items-end gap-2">
                  <Field label="2. Code affiché" htmlFor="code"><Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required /></Field>
                  <Button>Activer</Button>
                </form>
              </div>
            </div>
          ) : (
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="text-sm text-text-2">Protégez votre compte avec un code à usage unique en plus du mot de passe.{ctx.user.is_admin && " Obligatoire pour les administrateurs."}</p>
              <form action={startTotpSetupAction}><Button>Configurer</Button></form>
            </div>
          )}
        </Section>
      </Card>

      <Card>
        <Section title={<span className="inline-flex items-center gap-2"><KeyRound aria-hidden className="h-5 w-5 text-accent" /> Mot de passe</span>}>
          <p className="-mt-1 text-sm text-text-2">12 caractères minimum. Vérifié contre les fuites de données connues sans jamais être transmis (k-anonymat). {u?.password_changed_at && <>Dernier changement : {dateFr(u.password_changed_at)}.</>}</p>
          <form action={changePasswordAction} className="grid gap-3 sm:grid-cols-3">
            {u?.has_password && <Field label="Mot de passe actuel" htmlFor="current"><Input id="current" name="current" type="password" autoComplete="current-password" required /></Field>}
            <Field label="Nouveau mot de passe" htmlFor="password"><Input id="password" name="password" type="password" autoComplete="new-password" minLength={12} required /></Field>
            <Field label="Confirmation" htmlFor="confirm"><Input id="confirm" name="confirm" type="password" autoComplete="new-password" minLength={12} required /></Field>
            <div className="sm:col-span-3"><Button>Changer le mot de passe</Button></div>
          </form>
        </Section>
      </Card>

      <Card>
        <Section title={<span className="inline-flex items-center gap-2"><MonitorSmartphone aria-hidden className="h-5 w-5 text-accent" /> Sessions ouvertes</span>}>
          <ul className="flex flex-col divide-y divide-line text-sm">
            {sessions.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-3 py-2">
                <span>{device(s.user_agent)} {s.id === ctx.sessionId && <Badge tone="accent">cet appareil</Badge>}</span>
                <span className="tabular text-text-3">active {dateFr(s.last_seen_at, true)}</span>
              </li>
            ))}
          </ul>
          <form action={logoutEverywhereAction}><Button variant="secondary"><LogOut aria-hidden className="h-4 w-4" /> Se déconnecter de tous les appareils</Button></form>
        </Section>
      </Card>
    </div>
  );
}
