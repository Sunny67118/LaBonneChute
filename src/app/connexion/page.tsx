import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { Button, Card, Field, Flash, Input } from "@/components/ui";
import { loginAction, magicLinkAction } from "../actions/auth";

export const metadata = { title: "Connexion" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (await getCtx()) redirect(sp.next ?? "/tableau-de-bord");
  const demo = process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "true";
  return (
    <div className="mx-auto max-w-md">
      <h1 className="mb-4 text-2xl font-bold">Connexion</h1>
      <Flash sp={sp} />
      <Card>
        <form action={loginAction} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={sp.next ?? ""} />
          <Field label="E-mail" htmlFor="email">
            <Input id="email" name="email" type="text" inputMode="email" autoComplete="email" required defaultValue={sp.email} />
          </Field>
          <Field label="Mot de passe" htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <Button type="submit">Se connecter</Button>
        </form>
        <hr className="my-5 border-border" />
        <form action={magicLinkAction} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={sp.next ?? ""} />
          <Field label="Ou recevoir un lien magique par e-mail" htmlFor="email2">
            <Input id="email2" name="email" type="text" inputMode="email" autoComplete="email" required />
          </Field>
          <Button type="submit" variant="secondary">Recevoir le lien</Button>
        </form>
      </Card>
      {demo && (
        <Card className="mt-4 text-sm">
          <p className="font-semibold">Comptes de démonstration (environnement de démo uniquement)</p>
          <p className="mt-1 text-muted">Mot de passe : <code>demo1234</code></p>
          <ul className="mt-2 list-disc pl-5">
            <li><code>vendeur@demo</code> — Métallerie Kléber (Strasbourg)</li>
            <li><code>acheteur@demo</code> — Atelier Fabrik&apos;Est (Haguenau, ~30 km)</li>
            <li><code>admin@demo</code> — équipe La Bonne Chute</li>
          </ul>
        </Card>
      )}
      <p className="mt-4 text-center text-sm">
        Pas encore de compte ? <Link className="font-semibold text-orange underline" href="/inscription">Inscription gratuite</Link>
      </p>
    </div>
  );
}
