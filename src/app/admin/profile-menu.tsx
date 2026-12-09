"use client";
import Link from "next/link";
import { ArrowLeft, ChevronDown, KeyRound, LogOut, MonitorSmartphone, Shield } from "lucide-react";
import { logoutAction, logoutEverywhereAction } from "@/app/actions/auth";
import { ThemePicker } from "@/components/shell/theme-picker";
import type { ThemePref } from "@/app/actions/ui";

/** Menu profil du back-office : identité, thème, sécurité, quitter l'administration, déconnexion. */
export function AdminProfileMenu({ name, email, theme }: { name: string; email: string; theme: ThemePref }) {
  const initials = (name || email).split(/[\s@.]/).filter(Boolean).slice(0, 2).map((s) => s[0]?.toUpperCase()).join("");
  return (
    <details className="group relative ml-auto">
      <summary className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-full py-1 pl-1 pr-2 hover:bg-bg-3" aria-label="Menu du compte administrateur">
        <span className="grid h-9 w-9 place-items-center rounded-full bg-gradient-to-br from-accent to-bg-3 text-xs font-bold text-on-accent">{initials}</span>
        <ChevronDown className="h-4 w-4 text-text-3 transition group-open:rotate-180" aria-hidden />
      </summary>
      <div className="glass absolute right-0 z-50 mt-2 w-72 rounded-[16px] border border-line p-2 elevated">
        <div className="px-3 py-2">
          <p className="text-sm font-semibold">{name || email}</p>
          <p className="truncate text-xs text-text-2">{email}</p>
          <p className="mt-1 inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-text-2"><Shield className="h-3 w-3" aria-hidden /> Administrateur</p>
        </div>
        <div className="px-3 pb-2">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wider text-text-3">Thème</p>
          <ThemePicker initial={theme} />
        </div>
        <Link href="/compte/securite" className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm hover:bg-bg-3"><KeyRound className="h-4 w-4 text-text-3" aria-hidden /> Sécurité (mot de passe, double authentification)</Link>
        <Link href="/app" className="flex min-h-10 items-center gap-2 rounded-lg px-3 text-sm hover:bg-bg-3"><ArrowLeft className="h-4 w-4 text-text-3" aria-hidden /> Quitter l&apos;administration</Link>
        <form action={logoutAction} className="mt-1 border-t border-line pt-1">
          <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-sm text-danger hover:bg-bg-3"><LogOut className="h-4 w-4" aria-hidden /> Se déconnecter</button>
        </form>
        <form action={logoutEverywhereAction}>
          <button className="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 text-left text-xs text-text-2 hover:bg-bg-3"><MonitorSmartphone className="h-4 w-4" aria-hidden /> Se déconnecter de tous les appareils</button>
        </form>
      </div>
    </details>
  );
}
