"use client";
/**
 * Coquille de l'espace unique /app.
 * - Sélecteur central « Vendre | Acheter » (pastille à ressort), mémorisé (users.last_mode) et reflété dans l'URL.
 * - Le mode change l'accent (orange → vert, transition de --accent ≈ 350 ms), la navigation latérale
 *   (cascade 40 ms), l'action principale et le contenu (fondu + glissement dans le sens de la bascule).
 * - Organisation mono-rôle : bouton « + Activer la vente / l'achat » au lieu d'un sélecteur désactivé.
 * Jamais bloquant ; prefers-reduced-motion → fondu simple (MotionConfig reducedMotion="user").
 */
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState, useTransition } from "react";
import { AnimatePresence, motion, MotionConfig } from "motion/react";
import clsx from "clsx";
import { ArrowLeftRight, Bell, BellRing, Boxes, Building2, Camera, ChevronDown, ClipboardList, CreditCard, FileSpreadsheet, FileText, HandCoins, Heart, KeyRound, LayoutDashboard, Leaf, LifeBuoy, Lock, LogOut, MessagesSquare, MonitorSmartphone, Plus, QrCode, Radar, Repeat, Search, Shield, ShoppingBag } from "lucide-react";
import { Logo } from "./logo";
import { ThemePicker } from "./theme-picker";
import { duration, ease, spring, staggerDelay } from "@/lib/motion";
import { logoutAction, logoutEverywhereAction, switchOrgAction } from "@/app/actions/auth";
import { activateSideAction } from "@/app/actions/ui";

export type Mode = "sell" | "buy";
type Item = { href: string; label: string; icon: React.ComponentType<{ className?: string }>; primary?: boolean; exact?: boolean; locked?: string };

export interface ShellProps {
  userName: string;
  email: string;
  orgName: string;
  orgs: { id: string; name: string }[];
  orgId: string;
  canSell: boolean;
  canBuy: boolean;
  plan: string;
  /** Droit aux prévisions (Connecté) : sinon cadenas sur « Mon approvisionnement » */
  canForecast?: boolean;
  isAdmin: boolean;
  unread: number;
  unreadMessages: number;
  defaultMode: Mode;
  theme: "system" | "dark" | "light";
  children: React.ReactNode;
}

function navFor(mode: Mode, plan: string, canForecast = false): Item[] {
  if (mode === "sell")
    return [
      { href: "/app/vendre", label: "Accueil vendeur", icon: LayoutDashboard, exact: true },
      { href: "/app/vendre/declarer", label: "Déclarer des chutes", icon: Camera, primary: true },
      { href: "/app/vendre/lots", label: "Mes lots", icon: Boxes },
      { href: "/app/vendre/flux", label: "Mes sources régulières", icon: Repeat },
      { href: "/app/vendre/ventes", label: "Ventes et paiements", icon: HandCoins },
      plan === "essentiel"
        ? { href: "/app/vendre/qr", label: "QR code d'atelier", icon: QrCode }
        : { href: "/app/vendre/import", label: "Imports et API", icon: FileSpreadsheet },
    ];
  return [
    { href: "/app/acheter", label: "Accueil acheteur", icon: LayoutDashboard, exact: true },
    { href: "/app/acheter/catalogue", label: "Trouver de la matière", icon: Search, primary: true },
    { href: "/app/acheter/alertes", label: "Mes alertes", icon: BellRing },
    { href: "/app/acheter/besoins", label: "Cahiers des charges", icon: ClipboardList },
    { href: "/app/acheter/approvisionnement", label: "Mon approvisionnement", icon: Radar, locked: canForecast ? undefined : "Connecté" },
    { href: "/app/acheter/achats", label: "Mes achats", icon: ShoppingBag },
    { href: "/app/acheter/favoris", label: "Favoris", icon: Heart },
  ];
}

const COMMON: Item[] = [
  { href: "/app/messages", label: "Messages", icon: MessagesSquare },
  { href: "/app/documents", label: "Documents et registre", icon: FileText },
  { href: "/app/impact", label: "Impact RSE", icon: Leaf },
  { href: "/app/abonnement", label: "Abonnement", icon: CreditCard },
  { href: "/app/compte", label: "Compte et organisation", icon: Building2 },
  { href: "/aide", label: "Aide", icon: LifeBuoy },
];

const isActive = (path: string, it: Item) => (it.exact ? path === it.href : path === it.href || path.startsWith(it.href + "/"));

export function AppShell(p: ShellProps) {
  const path = usePathname();
  const router = useRouter();
  const urlMode: Mode | null = path.startsWith("/app/vendre") ? "sell" : path.startsWith("/app/acheter") ? "buy" : null;
  const [mode, setMode] = useState<Mode>(urlMode ?? p.defaultMode);
  const [dir, setDir] = useState(0);
  const [, startTransition] = useTransition();
  const [announce, setAnnounce] = useState("");

  // L'URL fait foi (navigation arrière, liens directs)
  useEffect(() => {
    if (urlMode && urlMode !== mode) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- l'URL est la source de vérité du mode
      setDir(urlMode === "buy" ? 1 : -1);
      setMode(urlMode);
    }
  }, [urlMode, mode]);

  const switchTo = (m: Mode) => {
    if (m === mode) return;
    setDir(m === "buy" ? 1 : -1);
    setMode(m);
    setAnnounce(m === "sell" ? "Mode Vendre activé" : "Mode Acheter activé");
    startTransition(() => router.push(m === "sell" ? "/app/vendre" : "/app/acheter"));
  };

  const both = p.canSell && p.canBuy;
  const items = navFor(mode, p.plan, p.canForecast);
  const primary = items.find((i) => i.primary)!;

  return (
    <MotionConfig reducedMotion="user">
      <div data-mode={mode} className="flex min-h-full flex-1 flex-col">
        <p aria-live="polite" className="sr-only">
          {announce}
        </p>
        {/* ---------- En-tête ---------- */}
        <header className="glass sticky top-0 z-50 border-b border-line/70">
          <div className="flex h-16 items-center gap-3 px-3 lg:px-5">
            <Link href="/app" className="flex shrink-0 items-center" aria-label="Accueil de mon espace">
              <span className="hidden sm:block"><Logo /></span>
              <span className="sm:hidden"><Logo compact /></span>
            </Link>
            <div className="flex flex-1 justify-center">
              {both ? (
                <ModeSwitch mode={mode} onChange={switchTo} />
              ) : (
                <form action={activateSideAction}>
                  <input type="hidden" name="side" value={p.canSell ? "buy" : "sell"} />
                  <button
                    className="inline-flex min-h-10 items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3 text-xs font-semibold text-text-2 transition hover:border-accent hover:text-text-1 sm:text-sm"
                    title={p.canSell ? "Achetez la matière de vos voisins : vous ne payez que 6 % de frais de service." : "Vendez vos chutes à vos voisins, plus cher qu'au recycleur."}
                  >
                    <Plus className="h-4 w-4" aria-hidden />
                    {p.canSell ? "Activer l'achat" : "Activer la vente"}
                  </button>
                </form>
              )}
            </div>
            <form action={mode === "buy" ? "/app/acheter/catalogue" : "/app/vendre/lots"} className="hidden xl:block" role="search">
              <label className="relative block">
                <span className="sr-only">Rechercher</span>
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-text-3" aria-hidden />
                <input name="q" placeholder={mode === "buy" ? "Acier, chêne, PEHD…" : "Rechercher un lot…"} className="h-10 w-56 rounded-full border border-line bg-bg-1 pl-9 pr-3 text-sm placeholder:text-text-3 focus:border-accent focus:outline-none" />
              </label>
            </form>
            <Link href="/app/notifications" className="relative grid h-11 w-11 place-items-center rounded-full hover:bg-bg-3" aria-label={`Notifications (${p.unread} non lues)`}>
              <Bell className="h-5 w-5" aria-hidden />
              {p.unread > 0 && <span className="tabular pulse-once absolute right-1.5 top-1.5 grid h-5 min-w-5 place-items-center rounded-full bg-accent px-1 text-[10px] font-bold text-on-accent">{p.unread > 99 ? "99+" : p.unread}</span>}
            </Link>
            <ProfileMenu {...p} />
          </div>
        </header>

        <div className="flex flex-1">
          {/* ---------- Barre latérale (tablette / desktop) ---------- */}
          <aside className="sticky top-16 hidden h-[calc(100vh-4rem)] w-64 shrink-0 flex-col gap-1 overflow-y-auto border-r border-line bg-bg-1/60 p-3 lg:flex" aria-label="Navigation de l'espace" data-agent-anchor="nav-principale">
            <AnimatePresence mode="popLayout" initial={false}>
              <motion.div key={mode} className="flex flex-col gap-1" initial="hidden" animate="show" exit="hidden">
                <p className="px-3 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">{mode === "sell" ? "Vendre" : "Acheter"}</p>
                {items.map((it, i) => (
                  <motion.div
                    key={it.href}
                    variants={{ hidden: { opacity: 0, x: dir * -10 }, show: { opacity: 1, x: 0, transition: { delay: staggerDelay(i) * 0.9, duration: duration.base, ease: ease.enter } } }}
                  >
                    <NavLink item={it} active={isActive(path, it)} />
                  </motion.div>
                ))}
              </motion.div>
            </AnimatePresence>
            <div className="mt-auto flex flex-col gap-1 border-t border-line pt-3">
              <p className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-[0.16em] text-text-3">Commun</p>
              {COMMON.map((it) => (
                <NavLink key={it.href} item={it} active={isActive(path, it)} badge={it.href === "/app/messages" ? p.unreadMessages : 0} />
              ))}
              {p.isAdmin && <NavLink item={{ href: "/admin", label: "Back-office", icon: Shield }} active={false} />}
            </div>
          </aside>

          {/* ---------- Contenu ---------- */}
          <main id="contenu" className="min-w-0 flex-1 px-4 pb-28 pt-6 lg:px-8 lg:pb-10">
            <AnimatePresence mode="wait" initial={false}>
              <motion.div
                key={urlMode ?? "common"}
                initial={{ opacity: 0, x: dir * 14 }}
                animate={{ opacity: 1, x: 0, transition: { duration: duration.base, ease: ease.enter } }}
                exit={{ opacity: 0, x: dir * -14, transition: { duration: duration.fast, ease: ease.exit } }}
                className="mx-auto w-full max-w-6xl"
              >
                {p.children}
              </motion.div>
            </AnimatePresence>
          </main>
        </div>

        {/* ---------- Barre d'onglets mobile ---------- */}
        <MobileTabs mode={mode} path={path} primary={primary} unreadMessages={p.unreadMessages} />
      </div>
    </MotionConfig>
  );
}

function NavLink({ item, active, badge = 0 }: { item: Item; active: boolean; badge?: number }) {
  const Icon = item.icon;
  if (item.primary)
    return (
      <Link
        href={item.href}
        aria-current={active ? "page" : undefined}
        className={clsx(
          "group my-1 flex min-h-11 items-center gap-3 rounded-[12px] px-3 text-sm font-semibold transition",
          "bg-accent text-on-accent shadow-[0_10px_28px_-14px_var(--accent)] hover:brightness-110 active:scale-[0.98]",
        )}
      >
        <Icon className="h-[18px] w-[18px]" aria-hidden />
        <motion.span key={item.label} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} transition={spring}>
          {item.label}
        </motion.span>
      </Link>
    );
  return (
    <Link
      href={item.href}
      aria-current={active ? "page" : undefined}
      className={clsx(
        "relative flex min-h-11 items-center gap-3 rounded-[12px] px-3 text-sm transition-colors",
        active ? "bg-bg-3 font-semibold text-text-1" : "text-text-2 hover:bg-bg-3/70 hover:text-text-1",
      )}
    >
      {active && <motion.span layoutId="nav-active" className="absolute inset-y-2 left-0 w-[3px] rounded-full bg-accent" transition={spring} />}
      <Icon className={clsx("h-[18px] w-[18px]", active && "text-accent")} aria-hidden />
      <span className="flex-1">{item.label}</span>
      {item.locked && (
        <span className="inline-flex items-center gap-1 rounded-full border border-line px-1.5 text-[10px] font-semibold text-text-2" title={`Inclus dans la formule ${item.locked}`}>
          <Lock aria-hidden className="h-3 w-3" />
          {item.locked}
        </span>
      )}
      {badge > 0 && <span className="tabular rounded-full bg-accent px-1.5 text-[10px] font-bold text-on-accent">{badge}</span>}
    </Link>
  );
}

/** Contrôle segmenté animé « Vendre | Acheter ». */
export function ModeSwitch({ mode, onChange }: { mode: Mode; onChange: (m: Mode) => void }) {
  return (
    <div role="radiogroup" aria-label="Mode de l'espace" className="relative grid grid-cols-2 rounded-full border border-line bg-bg-1 p-1 text-sm font-semibold">
      {(["sell", "buy"] as const).map((m) => {
        const on = mode === m;
        return (
          <button
            key={m}
            type="button"
            role="radio"
            aria-checked={on}
            onClick={() => onChange(m)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight" || e.key === "ArrowLeft") onChange(m === "sell" ? "buy" : "sell");
            }}
            className={clsx("relative z-10 flex min-h-9 items-center justify-center gap-1.5 rounded-full px-4 transition-colors duration-300 sm:px-6", on ? "text-on-accent" : "text-text-2 hover:text-text-1")}
          >
            {on && <motion.span layoutId="mode-pill" className="absolute inset-0 -z-10 rounded-full bg-accent shadow-[0_6px_20px_-8px_var(--accent)]" transition={spring} />}
            {m === "sell" ? <HandCoins className="h-4 w-4" aria-hidden /> : <ShoppingBag className="h-4 w-4" aria-hidden />}
            {m === "sell" ? "Vendre" : "Acheter"}
          </button>
        );
      })}
    </div>
  );
}

function MobileTabs({ mode, path, primary, unreadMessages }: { mode: Mode; path: string; primary: Item; unreadMessages: number }) {
  const tabs: Item[] =
    mode === "sell"
      ? [
          { href: "/app/vendre", label: "Accueil", icon: LayoutDashboard, exact: true },
          { href: "/app/vendre/lots", label: "Lots", icon: Boxes },
          { href: "/app/vendre/ventes", label: "Ventes", icon: HandCoins },
          { href: "/app/messages", label: "Messages", icon: MessagesSquare },
        ]
      : [
          { href: "/app/acheter", label: "Accueil", icon: LayoutDashboard, exact: true },
          { href: "/app/acheter/achats", label: "Achats", icon: ShoppingBag },
          { href: "/app/acheter/alertes", label: "Alertes", icon: BellRing },
          { href: "/app/messages", label: "Messages", icon: MessagesSquare },
        ];
  const left = tabs.slice(0, 2);
  const right = tabs.slice(2);
  const Tab = ({ t }: { t: Item }) => {
    const on = isActive(path, t);
    const Icon = t.icon;
    return (
      <Link href={t.href} aria-current={on ? "page" : undefined} className={clsx("relative flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-medium", on ? "text-accent" : "text-text-2")}>
        <Icon className="h-5 w-5" aria-hidden />
        {t.label}
        {t.href === "/app/messages" && unreadMessages > 0 && <span className="absolute right-[28%] top-2 h-2 w-2 rounded-full bg-accent" aria-label="Messages non lus" />}
      </Link>
    );
  };
  return (
    <nav aria-label="Navigation mobile" className="glass fixed inset-x-0 bottom-0 z-50 border-t border-line pb-[env(safe-area-inset-bottom)] lg:hidden">
      <div className="mx-auto flex max-w-lg items-center px-2">
        {left.map((t) => <Tab key={t.href} t={t} />)}
        <Link href={primary.href} className="-mt-6 grid h-14 w-14 shrink-0 place-items-center rounded-full bg-accent text-on-accent shadow-[0_10px_30px_-8px_var(--accent)] transition active:scale-95" aria-label={mode === "sell" ? "Déclarer des chutes" : "Chercher de la matière"}>
          <AnimatePresence mode="wait" initial={false}>
            <motion.span key={mode} initial={{ rotate: -90, opacity: 0, scale: 0.6 }} animate={{ rotate: 0, opacity: 1, scale: 1 }} exit={{ rotate: 90, opacity: 0, scale: 0.6 }} transition={spring}>
              {mode === "sell" ? <Plus className="h-7 w-7" aria-hidden /> : <Search className="h-6 w-6" aria-hidden />}
            </motion.span>
          </AnimatePresence>
        </Link>
        {right.map((t) => <Tab key={t.href} t={t} />)}
      </div>
    </nav>
  );
}

function ProfileMenu(p: ShellProps) {
  const initials = (p.userName || p.email).split(/[\s@.]/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <details className="group relative">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-bg-3" aria-label="Menu du compte">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-accent to-bg-3 text-xs font-bold text-on-accent">{initials}</span>
        <span className="hidden max-w-40 truncate text-sm md:inline">{p.orgName}</span>
        <ChevronDown className="hidden h-4 w-4 text-text-3 transition group-open:rotate-180 md:block" aria-hidden />
      </summary>
      <div className="glass absolute right-0 z-50 mt-2 w-72 rounded-[16px] border border-line p-2 elevated">
        <div className="px-3 py-2">
          <p className="text-sm font-semibold">{p.userName || p.email}</p>
          <p className="truncate text-xs text-text-2">{p.email}</p>
        </div>
        <div className="px-3 pb-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">Thème</p>
          <ThemePicker initial={p.theme} />
        </div>
        <MenuLink href="/app/compte" icon={Building2}>Compte et organisation</MenuLink>
        <MenuLink href="/app/abonnement" icon={CreditCard}>Abonnement</MenuLink>
        <MenuLink href="/compte/securite" icon={KeyRound}>Sécurité du compte</MenuLink>
        <MenuLink href="/app/vendre/integrations" icon={FileSpreadsheet}>API et webhooks</MenuLink>
        {p.isAdmin && <MenuLink href="/admin" icon={Shield}>Back-office</MenuLink>}
        {p.orgs.length > 1 && (
          <div className="mt-1 border-t border-line pt-1">
            <p className="px-3 py-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">Changer d&apos;organisation</p>
            {p.orgs.filter((o) => o.id !== p.orgId).map((o) => (
              <form key={o.id} action={switchOrgAction}>
                <input type="hidden" name="orgId" value={o.id} />
                <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm hover:bg-bg-3">
                  <ArrowLeftRight className="h-4 w-4 text-text-3" aria-hidden /> {o.name}
                </button>
              </form>
            ))}
          </div>
        )}
        <form action={logoutAction} className="mt-1 border-t border-line pt-1">
          <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-danger hover:bg-bg-3">
            <LogOut className="h-4 w-4" aria-hidden /> Se déconnecter
          </button>
        </form>
        <form action={logoutEverywhereAction}>
          <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-text-2 hover:bg-bg-3">
            <MonitorSmartphone className="h-4 w-4" aria-hidden /> Se déconnecter de tous les appareils
          </button>
        </form>
      </div>
    </details>
  );
}

function MenuLink({ href, icon: Icon, children }: { href: string; icon: React.ComponentType<{ className?: string }>; children: React.ReactNode }) {
  return (
    <Link href={href} className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm hover:bg-bg-3">
      <Icon className="h-4 w-4 text-text-3" aria-hidden />
      {children}
    </Link>
  );
}
