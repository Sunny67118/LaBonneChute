import { requireUser } from "@/server/auth";
import { BellPlus, Camera } from "lucide-react";
import { Button, ButtonLink, Card, Flash } from "@/components/ui";
import { OrgFields } from "@/components/org-fields";
import { createOrgAction } from "@/app/actions/auth";

export const metadata = { title: "Bienvenue" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireUser();
  if (sp.etape === "pret" && ctx.org) {
    return (
      <div className="mx-auto max-w-xl">
        <h1 className="text-2xl font-bold">C&apos;est prêt, {ctx.user.full_name?.split(" ")[0] ?? "bienvenue"} !</h1>
        <p className="mt-2 text-muted">
          {ctx.org.verification_status === "verified"
            ? "Votre entreprise a été vérifiée automatiquement (annuaire des entreprises)."
            : "Votre entreprise sera vérifiée par l'équipe sous 24 h. Vous pouvez déjà déclarer vos chutes."}
        </p>
        <div className="mt-6 grid gap-3">
          {ctx.org.can_sell && (
            <Card>
              <p className="font-semibold">Vendre : prenez votre benne en photo</p>
              <p className="text-sm text-muted">On reconnaît la matière, on estime le poids, on propose un prix. Vous confirmez.</p>
              <ButtonLink href="/app/vendre/declarer" className="mt-3"><Camera aria-hidden className="h-4 w-4" /> Déclarer ma première chute</ButtonLink>
            </Card>
          )}
          {ctx.org.can_buy && (
            <Card>
              <p className="font-semibold">Acheter : créez une alerte</p>
              <p className="text-sm text-muted">Matière + rayon autour de chez vous : on vous prévient dès qu&apos;un lot est publié.</p>
              <ButtonLink href="/app/acheter/alertes" variant="green" className="mt-3"><BellPlus aria-hidden className="h-4 w-4" /> Créer une alerte</ButtonLink>
            </Card>
          )}
        </div>
      </div>
    );
  }
  return (
    <div className="mx-auto max-w-xl">
      <h1 className="text-2xl font-bold">Votre entreprise</h1>
      <Flash sp={sp} />
      <Card className="mt-4">
        <form action={createOrgAction} className="flex flex-col gap-4">
          <OrgFields />
          <Button type="submit">Continuer</Button>
        </form>
      </Card>
    </div>
  );
}
