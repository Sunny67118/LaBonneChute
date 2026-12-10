import "server-only";
import { cache } from "react";
import { getDb } from "./db";

export interface GlossaryTerm {
  slug: string;
  term: string;
  definition: string;
  technical: string | null;
}

/** Glossaire (table `glossary_terms`, migration 0017) : une lecture par requête. */
export const getGlossary = cache(async (): Promise<GlossaryTerm[]> => {
  const db = await getDb();
  return db.query<GlossaryTerm>("select slug, term, definition, technical from glossary_terms order by position, term");
});

export async function glossaryTerm(slug: string) {
  return (await getGlossary()).find((t) => t.slug === slug) ?? null;
}
