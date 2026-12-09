import { getCtx } from "@/server/auth";
import { SiteHeader } from "@/components/shell/site-header";
import { SiteFooter } from "@/components/shell/site-footer";

export default async function SiteLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  return (
    <>
      <SiteHeader signedIn={Boolean(ctx)} />
      <main id="contenu" className="flex-1">
        {children}
      </main>
      <SiteFooter />
    </>
  );
}
