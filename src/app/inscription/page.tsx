import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { Button, Card, Field, Flash, Input } from "@/components/ui";
import { signupAction } from "../actions/auth";
import { OrgFields } from "@/components/org-fields";

export const metadata = { title: "Inscription" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (await getCtx()) redirect("/tableau-de-bord");
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-bold">Inscription gratuite</h1>
      <p className="mb-4 text-muted">Moins de 3 minutes. Votre SIRET suffit à pré-remplir l&apos;entreprise.</p>
      <Flash sp={sp} />
      <Card>
        <form action={signupAction} className="flex flex-col gap-4">
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 font-semibold">1. Vous</legend>
            <Field label="Nom et prénom" htmlFor="full_name"><Input id="full_name" name="full_name" required autoComplete="name" /></Field>
            <Field label="E-mail professionnel" htmlFor="email"><Input id="email" name="email" type="email" required autoComplete="email" /></Field>
            <Field label="Mot de passe (8 caractères min.)" htmlFor="password"><Input id="password" name="password" type="password" minLength={8} required autoComplete="new-password" /></Field>
          </fieldset>
          <fieldset className="flex flex-col gap-4">
            <legend className="mb-2 font-semibold">2. Votre entreprise</legend>
            <OrgFields />
          </fieldset>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="cgu" required className="mt-1 h-5 w-5" />
            <span>J&apos;accepte les <Link className="underline" href="/legal/cgu" target="_blank">CGU/CGV</Link> (dont l&apos;interdiction de contourner la plateforme) et la <Link className="underline" href="/legal/confidentialite" target="_blank">politique de confidentialité</Link>.</span>
          </label>
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="consent_ai" className="mt-1 h-5 w-5" />
            <span>J&apos;accepte que mes photos et corrections servent à améliorer la reconnaissance automatique (facultatif).</span>
          </label>
          <Button type="submit">Créer mon compte</Button>
        </form>
      </Card>
    </div>
  );
}
