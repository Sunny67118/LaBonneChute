"use client";
/** En-tête public : verre dépoli, se rétracte au défilement vers le bas et réapparaît vers le haut. */
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { Menu, X, LayoutDashboard } from "lucide-react";
import { Logo } from "./logo";

const LINKS = [
  { href: "/catalogue", label: "Catalogue" },
  { href: "/comment-ca-marche", label: "Comment ça marche" },
  { href: "/aide", label: "Aide" },
  { href: "/tarifs", label: "Tarifs" },
];

export function SiteHeader({ signedIn }: { signedIn: boolean }) {
  const [hidden, setHidden] = useState(false);
  // Menu ouvert pour une page donnée : il se referme de lui-même à la navigation.
  const [openPath, setOpenPath] = useState<string | null>(null);
  const last = useRef(0);
  const path = usePathname();
  useEffect(() => {
    const on = () => {
      const y = window.scrollY;
      setHidden(y > 120 && y > last.current);
      last.current = y;
    };
    window.addEventListener("scroll", on, { passive: true });
    return () => window.removeEventListener("scroll", on);
  }, []);
  const open = openPath === path;
  return (
    <header className={clsx("glass sticky top-0 z-50 border-b border-line/70 transition-transform duration-300", hidden && !open && "-translate-y-full")}>
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-4 px-4">
        <Link href="/" className="flex shrink-0 items-center gap-2" aria-label="La Bonne Chute — accueil">
          <Logo />
        </Link>
        <nav aria-label="Navigation principale" className="ml-4 hidden flex-1 items-center gap-1 md:flex">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className={clsx("rounded-lg px-3 py-2 text-sm font-medium transition-colors hover:bg-bg-3", path.startsWith(l.href) ? "text-text-1" : "text-text-2")}>
              {l.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto hidden items-center gap-2 md:flex">
          {signedIn ? (
            <Link href="/app" className="inline-flex min-h-11 items-center gap-2 rounded-[12px] bg-accent px-4 text-sm font-semibold text-on-accent">
              <LayoutDashboard className="h-4 w-4" aria-hidden /> Mon espace
            </Link>
          ) : (
            <>
              <Link href="/connexion" className="rounded-lg px-3 py-2 text-sm font-medium text-text-2 hover:bg-bg-3 hover:text-text-1">
                Connexion
              </Link>
              <Link href="/inscription" className="inline-flex min-h-11 items-center rounded-[12px] bg-accent-sell px-4 text-sm font-semibold text-on-accent shadow-[0_8px_24px_-10px_var(--accent-sell)] transition hover:brightness-110 active:scale-[0.97]">
                Inscription gratuite
              </Link>
            </>
          )}
        </div>
        <button type="button" className="ml-auto grid h-11 w-11 place-items-center rounded-lg hover:bg-bg-3 md:hidden" aria-expanded={open} aria-label={open ? "Fermer le menu" : "Ouvrir le menu"} onClick={() => setOpenPath(open ? null : path)}>
          {open ? <X className="h-5 w-5" aria-hidden /> : <Menu className="h-5 w-5" aria-hidden />}
        </button>
      </div>
      {open && (
        <nav aria-label="Menu mobile" className="stagger flex flex-col gap-1 border-t border-line px-4 py-3 md:hidden">
          {LINKS.map((l) => (
            <Link key={l.href} href={l.href} className="rounded-lg px-3 py-3 text-base hover:bg-bg-3">
              {l.label}
            </Link>
          ))}
          {signedIn ? (
            <Link href="/app" className="mt-2 rounded-[12px] bg-accent px-4 py-3 text-center font-semibold text-on-accent">Mon espace</Link>
          ) : (
            <>
              <Link href="/connexion" className="rounded-lg px-3 py-3 text-base hover:bg-bg-3">Connexion</Link>
              <Link href="/inscription" className="mt-2 rounded-[12px] bg-accent-sell px-4 py-3 text-center font-semibold text-on-accent">Inscription gratuite</Link>
            </>
          )}
        </nav>
      )}
    </header>
  );
}
