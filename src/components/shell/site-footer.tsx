import Link from "next/link";
import { Logo } from "./logo";

export function SiteFooter() {
  return (
    <footer className="grain mt-auto border-t border-line bg-bg-1">
      <div className="mx-auto grid max-w-7xl gap-8 px-4 py-10 md:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="flex flex-col gap-3">
          <Logo />
          <p className="max-w-xs text-sm text-text-2">La bourse locale des chutes industrielles en Alsace. Place de marché : ni entrepôt, ni transporteur, ni banque.</p>
          <p className="text-xs font-semibold text-accent-sell">Projet étudiant — tarifs indicatifs.</p>
        </div>
        <FooterCol title="Produit" links={[["/catalogue", "Catalogue"], ["/comment-ca-marche", "Comment ça marche"], ["/aide", "Aide"], ["/tarifs", "Tarifs"], ["/design", "Design system"]]} />
        <FooterCol title="Ressources" links={[["/api/docs", "API"], ["/statut", "État du service"], ["/legal/methodologie", "Méthodologie impact"], ["/aide", "Aide"]]} />
        <FooterCol title="Légal" links={[["/legal/cgu", "CGU/CGV"], ["/legal/confidentialite", "Confidentialité"], ["/legal/mentions-legales", "Mentions légales"], ["/securite", "Sécurité"]]} />
      </div>
    </footer>
  );
}

function FooterCol({ title, links }: { title: string; links: [string, string][] }) {
  return (
    <nav aria-label={title} className="flex flex-col gap-2 text-sm">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-text-3">{title}</p>
      {links.map(([h, l]) => (
        <Link key={h + l} href={h} className="text-text-2 transition-colors hover:text-text-1">
          {l}
        </Link>
      ))}
    </nav>
  );
}
