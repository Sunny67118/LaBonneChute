import Link from "next/link";
import { redirect } from "next/navigation";
import { FileCheck2, Lock, Recycle } from "lucide-react";
import { getCtx } from "@/server/auth";
import { Button, Field, Flash, Input } from "@/components/ui";
import { MaterialArt } from "@/components/material-art";
import { DemoAccounts } from "@/components/demo-accounts";
import { loginAction, magicLinkAction } from "@/app/actions/auth";

export const metadata = { title: "Connexion" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  if (await getCtx()) redirect(sp.next ?? "/app");
  const demo = process.env.NODE_ENV !== "production" || process.env.DEMO_MODE === "true";
  return (
    <div className="grid overflow-hidden rounded-3xl border border-line bg-bg-2 lg:grid-cols-[1.05fr_1fr]">
      {/* Panneau visuel */}
      <aside className="grain blueprint relative hidden flex-col justify-between gap-8 overflow-hidden bg-bg-1 p-10 lg:flex" aria-hidden>
        <div className="grid grid-cols-3 gap-3 opacity-90">
          {(["acier", "bois", "aluminium", "plastique", "inox", "cuivre_laiton"] as const).map((m, i) => (
            <MaterialArt key={m} material={m} form={["profilé", "panneau", "tôle", "plaque", "tube", "barre"][i]} seed={`login-${m}`} className="rise aspect-[4/3] h-auto rounded-xl" />
          ))}
        </div>
        <div>
          <p className="font-display text-3xl font-bold leading-tight">Vos chutes valent plus<br />que le prix du ferrailleur.</p>
          <ul className="mt-6 flex flex-col gap-3 text-sm text-text-2">
            <li className="flex items-center gap-2"><Recycle className="h-4 w-4 text-accent-buy" /> Matière réemployée à moins de 50 km</li>
            <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-accent-sell" /> Paiement retenu jusqu&apos;à la pesée</li>
            <li className="flex items-center gap-2"><FileCheck2 className="h-4 w-4 text-accent" /> Documents et registre générés pour vous</li>
          </ul>
        </div>
      </aside>

      {/* Formulaire */}
      <div className="flex flex-col gap-5 p-6 sm:p-10">
        <div>
          <h1 className="font-display text-3xl font-bold">Connexion</h1>
          <p className="mt-1 text-sm text-text-2">Un seul compte pour vendre et acheter.</p>
        </div>
        <Flash sp={sp} />
        <form action={loginAction} className="flex flex-col gap-4">
          <input type="hidden" name="next" value={sp.next ?? ""} />
          <Field label="E-mail" htmlFor="email">
            <Input id="email" name="email" type="text" inputMode="email" autoComplete="email" required defaultValue={sp.email} />
          </Field>
          <Field label="Mot de passe" htmlFor="password">
            <Input id="password" name="password" type="password" autoComplete="current-password" required />
          </Field>
          <Button id="login-submit" type="submit">Se connecter</Button>
        </form>
        <div className="flex items-center gap-3 text-xs text-text-3"><span className="h-px flex-1 bg-line" /> ou <span className="h-px flex-1 bg-line" /></div>
        <form action={magicLinkAction} className="flex flex-col gap-3">
          <input type="hidden" name="next" value={sp.next ?? ""} />
          <Field label="Recevoir un lien de connexion par e-mail" htmlFor="email2">
            <Input id="email2" name="email" type="text" inputMode="email" autoComplete="email" required />
          </Field>
          <Button type="submit" variant="secondary">Recevoir le lien</Button>
        </form>
        {demo && <DemoAccounts />}
        <p className="text-center text-sm text-text-2">
          Pas encore de compte ? <Link className="font-semibold text-accent underline" href="/inscription">Inscription gratuite</Link>
        </p>
      </div>
    </div>
  );
}
