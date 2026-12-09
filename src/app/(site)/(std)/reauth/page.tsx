import { LockKeyhole } from "lucide-react";
import { requireUser } from "@/server/auth";
import { Button, Card, Field, Flash, Input } from "@/components/ui";
import { reauthAction } from "@/app/actions/auth";

export const metadata = { title: "Confirmez votre identité" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireUser();
  const next = sp.next && sp.next.startsWith("/") && !sp.next.startsWith("//") ? sp.next : "/app";
  return (
    <div className="mx-auto w-full max-w-md">
      <Card className="flex flex-col gap-4 p-8">
        <LockKeyhole aria-hidden className="h-8 w-8 text-accent" />
        <h1 className="font-display text-2xl font-bold">Confirmez votre identité</h1>
        <p className="text-sm text-text-2">Cette action est sensible (formule, clés API, export de données, sécurité du compte). Confirmez-la pour continuer.</p>
        <Flash sp={sp} />
        <form action={reauthAction} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={next} />
          {ctx.user.totp_enabled ? (
            <Field label="Code de votre application d'authentification" htmlFor="code">
              <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" maxLength={7} required autoFocus />
            </Field>
          ) : (
            <Field label="Mot de passe" htmlFor="password">
              <Input id="password" name="password" type="password" autoComplete="current-password" required autoFocus />
            </Field>
          )}
          <Button>Confirmer</Button>
        </form>
      </Card>
    </div>
  );
}
