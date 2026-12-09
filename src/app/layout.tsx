import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getCtx } from "@/server/auth";
import { getDb } from "@/server/db";
import { logoutAction, switchOrgAction } from "./actions/auth";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: { default: "La Bonne Chute — Vos chutes valent plus", template: "%s · La Bonne Chute" },
  description: "Vendez vos chutes de production propres à un industriel voisin (moins de 50 km), plus cher qu'au recycleur, sans paperasse.",
  manifest: "/manifest.webmanifest",
};

export const viewport: Viewport = { themeColor: "#24292f", width: "device-width", initialScale: 1 };

function NavLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="whitespace-nowrap rounded-md px-3 py-2 text-sm font-medium text-white/85 hover:bg-white/10 hover:text-white">
      {children}
    </Link>
  );
}

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const ctx = await getCtx();
  let unread = 0;
  if (ctx?.org) {
    const db = await getDb();
    unread = (await db.one<{ n: number }>("select count(*)::int as n from notifications where organization_id = $1 and read_at is null", [ctx.org.id]))?.n ?? 0;
  }
  const org = ctx?.org;
  return (
    <html lang="fr" className="h-full antialiased">
      <body className="flex min-h-full flex-col">
        <a href="#contenu" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
          Aller au contenu
        </a>
        <header className="sticky top-0 z-40 bg-steel text-white shadow">
          <div className="mx-auto flex max-w-7xl items-center gap-3 px-4 py-2">
            <Link href={ctx ? "/tableau-de-bord" : "/"} className="flex shrink-0 items-center gap-2 font-bold">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src="/brand/logo_la_bonne_chute.svg" alt="" width={32} height={32} />
              <span className="hidden sm:inline">La Bonne Chute</span>
            </Link>
            <nav aria-label="Navigation principale" className="flex flex-1 items-center gap-1 overflow-x-auto">
              {!ctx && (
                <>
                  <NavLink href="/catalogue">Catalogue</NavLink>
                  <NavLink href="/aide">Comment ça marche</NavLink>
                  <NavLink href="/tarifs">Tarifs</NavLink>
                </>
              )}
              {org && (
                <>
                  <NavLink href="/tableau-de-bord">Accueil</NavLink>
                  {org.can_sell && <NavLink href="/declarer">📷 Déclarer</NavLink>}
                  {org.can_sell && <NavLink href="/lots">Mes lots</NavLink>}
                  {org.can_sell && <NavLink href="/ventes">Ventes</NavLink>}
                  {org.can_buy && <NavLink href="/catalogue">Catalogue</NavLink>}
                  {org.can_buy && <NavLink href="/achats">Achats</NavLink>}
                  {org.can_buy && <NavLink href="/alertes">Alertes</NavLink>}
                  <NavLink href="/documents">Documents</NavLink>
                  <NavLink href="/impact">Impact</NavLink>
                </>
              )}
              {ctx?.user.is_admin && <NavLink href="/admin">⚙ Admin</NavLink>}
            </nav>
            <div className="flex shrink-0 items-center gap-1">
              {ctx ? (
                <>
                  {org && (
                    <Link href="/notifications" className="relative rounded-md px-2 py-2 hover:bg-white/10" aria-label={`Notifications (${unread} non lues)`}>
                      🔔
                      {unread > 0 && <span className="absolute -right-0.5 -top-0.5 rounded-full bg-orange px-1.5 text-[10px] font-bold">{unread}</span>}
                    </Link>
                  )}
                  <details className="relative">
                    <summary className="cursor-pointer list-none rounded-md px-2 py-2 text-sm hover:bg-white/10" aria-label="Menu du compte">
                      👤 <span className="hidden md:inline">{org?.name ?? ctx.user.email}</span>
                    </summary>
                    <div className="absolute right-0 mt-1 w-64 rounded-lg border border-border bg-surface p-2 text-foreground shadow-lg">
                      <p className="px-2 py-1 text-xs text-muted">{ctx.user.email}</p>
                      {org && (
                        <>
                          <Link className="block rounded px-2 py-2 text-sm hover:bg-background" href="/parametres">Paramètres de l&apos;organisation</Link>
                          <Link className="block rounded px-2 py-2 text-sm hover:bg-background" href="/abonnement">Mon abonnement</Link>
                          {org.plan !== "essentiel" && <Link className="block rounded px-2 py-2 text-sm hover:bg-background" href="/import">Import Excel / CSV</Link>}
                          <Link className="block rounded px-2 py-2 text-sm hover:bg-background" href="/integrations">API & webhooks</Link>
                        </>
                      )}
                      {ctx.orgs.length > 1 &&
                        ctx.orgs.map((o) => (
                          <form key={o.id} action={switchOrgAction}>
                            <input type="hidden" name="orgId" value={o.id} />
                            <button className="block w-full rounded px-2 py-2 text-left text-sm hover:bg-background">↔ {o.name}</button>
                          </form>
                        ))}
                      <form action={logoutAction}>
                        <button className="block w-full rounded px-2 py-2 text-left text-sm text-danger hover:bg-background">Se déconnecter</button>
                      </form>
                    </div>
                  </details>
                </>
              ) : (
                <>
                  <Link href="/connexion" className="rounded-md px-3 py-2 text-sm hover:bg-white/10">Connexion</Link>
                  <Link href="/inscription" className="rounded-md bg-orange px-3 py-2 text-sm font-semibold">Inscription gratuite</Link>
                </>
              )}
            </div>
          </div>
        </header>
        <main id="contenu" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
          {children}
        </main>
        <footer className="border-t border-border bg-surface">
          <div className="mx-auto flex max-w-7xl flex-col gap-2 px-4 py-4 text-xs text-muted sm:flex-row sm:items-center sm:justify-between">
            <p>
              <strong className="text-orange">Projet étudiant — tarifs indicatifs.</strong> La Bonne Chute est une place de marché : ni entrepôt, ni transporteur, ni banque.
            </p>
            <nav aria-label="Liens légaux" className="flex flex-wrap gap-3">
              <Link href="/legal/cgu">CGU/CGV</Link>
              <Link href="/legal/confidentialite">Confidentialité</Link>
              <Link href="/legal/mentions-legales">Mentions légales</Link>
              <Link href="/legal/methodologie">Méthodologie impact</Link>
              <Link href="/aide">Aide</Link>
              <Link href="/api/docs">API</Link>
              <Link href="/statut">État du service</Link>
            </nav>
          </div>
        </footer>
        <script
          dangerouslySetInnerHTML={{
            __html: `if('serviceWorker' in navigator && location.protocol==='https:'||location.hostname==='localhost'){window.addEventListener('load',()=>navigator.serviceWorker&&navigator.serviceWorker.register('/sw.js').catch(()=>{}))}`,
          }}
        />
      </body>
    </html>
  );
}
