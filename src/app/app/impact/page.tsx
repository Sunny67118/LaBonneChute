import Link from "next/link";
import { BadgeCheck, Download, Leaf, MapPin, Recycle, Wallet } from "lucide-react";
import { requireOrg } from "@/server/auth";
import { getDb } from "@/server/db";
import { impactLines, METHODOLOGY } from "@/server/impact-service";
import { impactSeries } from "@/server/dashboard";
import { signedUrl } from "@/server/storage";
import { getEntitlements } from "@/server/entitlements";
import { Alert, Badge, Button, Card, Field, Flash, Input, Kpi, MaterialDot, PageHeader, Section } from "@/components/ui";
import { AreaChart } from "@/components/charts";
import { CountUp } from "@/components/count-up";
import { ImpactStamp } from "@/components/impact-stamp";
import { dateFr, materialLabel, num } from "@/lib/format";
import { generateCertificateAction } from "@/app/actions/misc";

export const metadata = { title: "Impact RSE" };

export default async function Page({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const ctx = await requireOrg();
  const level = (await getEntitlements(ctx.org)).rseLevel;
  const [{ impact, revenueCents, count }, certs, series] = await Promise.all([
    impactLines({ orgId: ctx.org.id, role: "any" }),
    (await getDb()).query<{ public_id: string; period_start: string; period_end: string; level: string; tonnes_reused: string; storage_path: string | null; created_at: string }>(
      "select c.*, d.storage_path from impact_certificates c left join documents d on d.id = c.document_id where c.organization_id = $1 order by c.created_at desc",
      [ctx.org.id],
    ),
    impactSeries(ctx.org.id),
  ]);
  const y = new Date().getFullYear();
  const latest = certs[0];
  const maxT = Math.max(...impact.byMaterial.map((m) => m.tonnes), 0.001);
  return (
    <div className="flex flex-col gap-6">
      <PageHeader
        eyebrow="Commun"
        title="Preuve d'impact — ODD 12"
        subtitle={
          <span className="inline-flex flex-wrap items-center gap-2">
            Niveau de certificat : <Badge tone={level === "complet" ? "green" : "neutral"}>{level === "complet" ? "Complet" : "Simple"}</Badge>
            {level === "simple" && <Link className="text-sm text-accent underline" href="/app/abonnement">Passer au complet</Link>}
          </span>
        }
      />
      <Flash sp={sp} />

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Kpi tone="success" icon={<Recycle className="h-4 w-4" />} label="Matière détournée de la benne" value={<CountUp value={impact.tonnesReused} kind="t" />} hint={`${count} transaction(s)`} series={series.map((s) => s.cumul)} />
        <Kpi tone="success" icon={<Leaf className="h-4 w-4" />} label="CO2e évité" value={impact.co2AvoidedKg == null ? <span className="text-xl text-text-2">non calculé</span> : <><CountUp value={impact.co2AvoidedKg} kind="int" /> kg</>} hint={impact.co2Note ?? "Base Empreinte ADEME"} />
        <Kpi icon={<MapPin className="h-4 w-4" />} label="Distance moyenne" value={impact.avgDistanceKm == null ? "—" : <CountUp value={impact.avgDistanceKm} kind="km" />} hint="Circuit court alsacien" />
        <Kpi icon={<Wallet className="h-4 w-4" />} label="Revenus rendus (ventes nettes)" value={<CountUp value={revenueCents} kind="eur0" />} />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <Section title="Tonnes réemployées, cumul sur 12 mois">
            <AreaChart
              labels={series.map((s) => s.label)}
              format={(n) => `${num(n, 2)} t`}
              series={[{ name: "Cumul (ventes + achats)", values: series.map((s) => s.cumul), color: "var(--success)" }]}
              height={200}
            />
          </Section>
        </Card>
        <Card>
          <Section title="Par matière">
            {impact.byMaterial.length === 0 ? (
              <p className="text-sm text-text-2">Pas encore de matière réutilisée.</p>
            ) : (
              <ul className="flex flex-col gap-3">
                {impact.byMaterial.map((m, i) => (
                  <li key={m.material}>
                    <div className="mb-1 flex items-center justify-between gap-2 text-sm">
                      <MaterialDot material={m.material} label={materialLabel(m.material)} />
                      <span className="tabular">
                        {num(m.tonnes, 2)} t
                        <span className="ml-2 text-xs text-text-3">{m.co2AvoidedKg == null ? "CO2 non calculé" : `${num(m.co2AvoidedKg)} kg CO2e`}</span>
                      </span>
                    </div>
                    <div className="h-2 overflow-hidden rounded-full bg-bg-3">
                      <div className="h-full rounded-full" style={{ width: `${(m.tonnes / maxT) * 100}%`, background: `var(--mat-${m.material}, var(--mat-autre))`, animation: `rise 600ms var(--ease-enter) ${i * 80}ms both` }} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </Section>
        </Card>
      </div>

      <div className="grid gap-4 lg:grid-cols-[1fr_1.2fr]">
        <Card className="flex flex-col gap-4">
          <h2 className="font-display text-lg font-semibold">Générer un certificat</h2>
          <p className="text-sm text-text-2">PDF numéroté, horodaté, avec empreinte et page de vérification publique.</p>
          <form action={generateCertificateAction} className="flex flex-wrap items-end gap-2">
            <Field label="Du" htmlFor="f"><Input id="f" name="from" type="date" defaultValue={`${y}-01-01`} /></Field>
            <Field label="Au" htmlFor="t"><Input id="t" name="to" type="date" defaultValue={`${y}-12-31`} /></Field>
            <Button variant="green"><BadgeCheck aria-hidden className="h-4 w-4" /> Générer</Button>
          </form>
          {certs.length > 0 && (
            <ul className="flex flex-col divide-y divide-line text-sm">
              {certs.map((c) => (
                <li key={c.public_id} className="flex flex-wrap items-center gap-2 py-2">
                  <span className="tabular font-semibold">{c.public_id}</span>
                  <span className="text-text-3">{dateFr(c.period_start)} → {dateFr(c.period_end)}</span>
                  <span className="tabular ml-auto">{num(c.tonnes_reused, 2)} t</span>
                  {c.storage_path && (
                    <a className="inline-flex items-center gap-1 text-accent underline" href={signedUrl(c.storage_path)} target="_blank" rel="noreferrer">
                      <Download aria-hidden className="h-3.5 w-3.5" /> PDF
                    </a>
                  )}
                  <Link className="text-text-2 underline" href={`/verifier/${c.public_id}`}>Vérifier</Link>
                </li>
              ))}
            </ul>
          )}
        </Card>

        {/* Aperçu « papier » du dernier certificat, avec tampon */}
        <div className="relative min-h-72 overflow-hidden rounded-2xl border border-line bg-[#f7f5ef] p-6 pb-10 text-[#1c2126] shadow-xl">
          <div className="blueprint absolute inset-0 opacity-30" aria-hidden />
          <div className="relative pr-0 sm:pr-36">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#5b6670]">Certificat d&apos;impact</p>
            <p className="font-display text-2xl font-bold">{ctx.org.name}</p>
            {latest ? (
              <>
                <p className="mt-1 text-sm text-[#5b6670]">Période du {dateFr(latest.period_start)} au {dateFr(latest.period_end)} · niveau {latest.level}</p>
                <p className="tabular mt-6 font-display text-5xl font-bold">{num(latest.tonnes_reused, 2)} t</p>
                <p className="text-sm text-[#5b6670]">de matière détournée de la benne et réemployée en Alsace</p>
                <p className="tabular mt-6 text-xs text-[#5b6670]">N° {latest.public_id} · vérifiable sur /verifier/{latest.public_id}</p>
              </>
            ) : (
              <p className="mt-4 text-sm text-[#5b6670]">Générez votre premier certificat pour le voir ici.</p>
            )}
          </div>
          {latest && <ImpactStamp id={latest.public_id} className="absolute bottom-4 right-4 h-32 w-32" />}
        </div>
      </div>

      <Alert>Relevé d&apos;impact : n&apos;ouvre droit à aucune compensation d&apos;émissions. Aucun chiffre CO2 n&apos;est affiché sans facteur d&apos;émission renseigné et sourcé.</Alert>
      <Card>
        <details>
          <summary className="cursor-pointer font-display font-semibold">Méthodologie</summary>
          <ul className="mt-3 list-disc pl-5 text-sm text-text-2">{METHODOLOGY.map((m) => <li key={m}>{m}</li>)}</ul>
        </details>
      </Card>
    </div>
  );
}
