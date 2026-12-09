import { redirect } from "next/navigation";
import { getCtx } from "@/server/auth";
import { ButtonLink, Card } from "@/components/ui";
import { SavingsSimulator } from "@/components/savings-simulator";
import { getPlans } from "@/server/settings";

export default async function Home() {
  const ctx = await getCtx();
  if (ctx) redirect(ctx.user.is_admin && !ctx.org ? "/admin" : "/tableau-de-bord");
  const plans = await getPlans();
  const vol = plans.find((p) => p.code === "volume");
  const ess = plans.find((p) => p.code === "essentiel");
  return (
    <div className="flex flex-col gap-10">
      <section className="rounded-2xl bg-steel px-6 py-12 text-white sm:px-10">
        <p className="text-sm font-semibold uppercase tracking-widest text-orange">Bourse locale des chutes — Alsace</p>
        <h1 className="mt-2 text-4xl font-extrabold sm:text-5xl">Vos chutes valent plus.</h1>
        <p className="mt-4 max-w-2xl text-lg text-white/85">
          Vendez vos chutes de production propres à un industriel voisin (moins de 50 km), plus cher qu&apos;au recycleur, <strong>sans paperasse</strong>.
          Une photo, on s&apos;occupe du reste : prix, paiement sécurisé, documents, preuve d&apos;impact.
        </p>
        <p className="mt-4 text-xl italic text-white">« Chez vous, c&apos;est un déchet. Chez le voisin, c&apos;est un projet. »</p>
        <div className="mt-8 flex flex-wrap gap-3">
          <ButtonLink href="/inscription">Inscription gratuite</ButtonLink>
          <ButtonLink href="/catalogue" variant="secondary">Voir les lots disponibles</ButtonLink>
        </div>
      </section>
      <section className="grid gap-4 md:grid-cols-3">
        {[
          ["📷 1. Une photo", "Photo de la benne, du rack ou de la palette. L'IA reconnaît la matière, estime le poids et propose un prix entre 40 et 60 % du neuf. Vous confirmez."],
          ["🤝 2. Un voisin achète", "Les acheteurs à moins de 50 km sont alertés. Paiement sécurisé : l'argent est retenu jusqu'à la réception."],
          ["📄 3. Zéro paperasse", "Registre des déchets, certificat de cession, facture et certificat d'impact RSE (ODD 12) générés en un clic."],
        ].map(([t, d]) => (
          <Card key={t}>
            <h2 className="text-lg font-bold">{t}</h2>
            <p className="mt-2 text-sm text-muted">{d}</p>
          </Card>
        ))}
      </section>
      <section>
        <h2 className="mb-3 text-2xl font-bold">Combien pouvez-vous gagner ?</h2>
        <Card>
          <SavingsSimulator volumeMonthlyCents={Number(vol?.monthly_price_cents ?? 15900)} commissionRate={Number(ess?.seller_commission_rate ?? 0.06)} />
          <p className="mt-3 text-xs text-muted">Exemple : 20 t d&apos;acier par an. Valeurs indicatives à valider (projet étudiant).</p>
        </Card>
      </section>
      <section className="grid gap-4 md:grid-cols-2">
        <Card>
          <h2 className="font-bold">Ce que La Bonne Chute n&apos;est pas</h2>
          <p className="mt-2 text-sm text-muted">Ni entrepôt, ni transporteur, ni banque : nous ne touchons jamais la matière. Le paiement passe par un prestataire agréé (Stripe Connect) et n&apos;est libéré au vendeur qu&apos;à la réception.</p>
        </Card>
        <Card>
          <h2 className="font-bold">Pour qui ?</h2>
          <p className="mt-2 text-sm text-muted">Vendeurs : métallerie, mécanique, menuiserie, plasturgie, surstocks. Acheteurs : industriels, artisans, ateliers, écoles techniques, fablabs.</p>
        </Card>
      </section>
    </div>
  );
}
