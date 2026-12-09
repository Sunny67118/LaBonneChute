import Link from "next/link";
import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { Card, Flash } from "@/components/ui";
import { SignupWizard } from "@/components/signup-wizard";
import { signupAction } from "@/app/actions/auth";

export const metadata = { title: "Inscription" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (await getCtx()) redirect("/app");
  const mode = sp.mode === "acheter" || sp.mode === "les-deux" || sp.mode === "vendre" ? sp.mode : undefined;
  return (
    <div className="mx-auto max-w-2xl">
      <p className="text-xs font-semibold uppercase tracking-[0.2em] text-accent">Inscription gratuite</p>
      <h1 className="font-display text-3xl font-bold">Créez votre compte en 3 minutes</h1>
      <p className="mb-6 text-text-2">Votre SIRET suffit à pré-remplir l&apos;entreprise. Déjà inscrit ? <Link className="text-accent underline" href="/connexion">Connexion</Link></p>
      <Flash sp={sp} />
      <Card className="p-6 sm:p-8">
        <SignupWizard action={signupAction} initialMode={mode} />
      </Card>
    </div>
  );
}
