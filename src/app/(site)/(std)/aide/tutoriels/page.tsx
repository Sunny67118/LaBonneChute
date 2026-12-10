import { PageHeader } from "@/components/ui";
import { IllustratedTutorial } from "@/components/illustrations/tutorial";
import { TUTORIALS } from "@/components/illustrations/tutorials";

export const metadata = { title: "Tutoriels illustrés" };

/** Tutoriels A à D (P4). */
export default function Page() {
  return (
    <div className="flex flex-col gap-10">
      <PageHeader title="Tutoriels illustrés" subtitle="Quatre parcours, trois étapes chacun." />
      <nav aria-label="Tutoriels" className="flex flex-wrap gap-2 text-sm">
        {Object.entries(TUTORIALS).map(([k, t]) => <a key={k} href={`#${k}`} className="rounded-full border border-line px-3 py-1.5 hover:border-line-strong">{t.title}</a>)}
      </nav>
      {Object.entries(TUTORIALS).map(([k, t]) => (
        <section key={k} id={k} aria-labelledby={`${k}-t`} className="scroll-mt-24">
          <h2 id={`${k}-t`} className="font-display text-2xl font-bold">{t.title}</h2>
          <p className="mb-4 mt-1 text-text-2">{t.intro}</p>
          <IllustratedTutorial steps={t.steps} />
        </section>
      ))}
    </div>
  );
}
