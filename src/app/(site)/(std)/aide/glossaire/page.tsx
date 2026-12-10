import Link from "next/link";
import { Card, PageHeader } from "@/components/ui";
import { getGlossary } from "@/server/glossary";

export const metadata = { title: "Glossaire" };

/** Glossaire en langage courant (N3) : chaque bulle « ? » de l'application renvoie ici. */
export default async function Page() {
  const terms = await getGlossary();
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      <PageHeader title="Glossaire" subtitle="Les mots de l'approvisionnement, expliqués simplement." />
      <Card>
        <dl className="flex flex-col divide-y divide-line">
          {terms.map((t) => (
            <div key={t.slug} id={t.slug} className="scroll-mt-24 py-3 target:bg-accent/5">
              <dt className="font-semibold">{t.term}{t.technical && <span className="ml-2 text-xs font-normal text-text-3">(terme technique : {t.technical})</span>}</dt>
              <dd className="mt-1 text-sm text-text-2">{t.definition}</dd>
            </div>
          ))}
        </dl>
      </Card>
      <p className="text-sm text-text-2">Pour aller plus loin : <Link href="/aide/radar" className="underline">comment sont calculées la fiabilité et les prévisions</Link>.</p>
    </div>
  );
}
