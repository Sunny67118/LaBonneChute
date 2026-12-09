import { redirect } from "next/navigation";
import { ShieldCheck } from "lucide-react";
import { getPendingMfa } from "@/server/auth";
import { Button, Card, Field, Flash, Input } from "@/components/ui";
import { verifyMfaAction } from "@/app/actions/auth";

export const metadata = { title: "Double authentification" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (!(await getPendingMfa())) redirect("/connexion");
  return (
    <div className="mx-auto w-full max-w-md">
      <Card className="flex flex-col gap-4 p-8">
        <ShieldCheck aria-hidden className="h-8 w-8 text-accent" />
        <h1 className="font-display text-2xl font-bold">Code de vérification</h1>
        <p className="text-sm text-text-2">Saisissez le code à 6 chiffres affiché par votre application d&apos;authentification.</p>
        <Flash sp={sp} />
        <form action={verifyMfaAction} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={sp.next ?? "/app"} />
          <Field label="Code à 6 chiffres" htmlFor="code">
            <Input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9 ]{6,7}" maxLength={7} required autoFocus />
          </Field>
          <Button>Valider</Button>
        </form>
      </Card>
    </div>
  );
}
