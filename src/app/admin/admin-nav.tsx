"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";
import { BookText, ChartLine, Boxes, Building2, FileClock, Gavel, HandCoins, Mail, Map, Radar, Sparkles, Users, SlidersHorizontal, FlaskConical, Activity, Plug, Bird } from "lucide-react";

const LINKS = [
  ["/admin", "KPI", ChartLine],
  ["/admin/organisations", "Organisations", Building2],
  ["/admin/lots", "Lots", Boxes],
  ["/admin/transactions", "Transactions", HandCoins],
  ["/admin/litiges", "Litiges", Gavel],
  ["/admin/matching", "Matching assisté", Radar],
  ["/admin/referentiels", "Référentiels & tarifs", SlidersHorizontal],
  ["/admin/matieres", "Référentiels matières", FlaskConical],
  ["/admin/radar", "Radar d'approvisionnement", Activity],
  ["/admin/connecteurs", "Connecteurs ERP", Plug],
  ["/admin/agent", "Agent IA (Chuti)", Bird],
  ["/admin/regions", "Régions", Map],
  ["/admin/prospects", "CRM prospects", Users],
  ["/admin/textes", "Textes légaux", BookText],
  ["/admin/audit", "Journal d'audit", FileClock],
  ["/admin/emails", "E-mails envoyés", Mail],
  ["/admin/ia", "IA", Sparkles],
] as const;

export function AdminNav() {
  const path = usePathname();
  return (
    <nav aria-label="Administration" className="mb-6 flex gap-1 overflow-x-auto rounded-[14px] border border-line bg-bg-2 p-1">
      {LINKS.map(([href, label, Icon]) => {
        const on = href === "/admin" ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className={clsx("inline-flex min-h-10 items-center gap-1.5 whitespace-nowrap rounded-[10px] px-3 text-sm font-medium transition-colors", on ? "bg-bg-3 text-text-1" : "text-text-2 hover:bg-bg-3/60 hover:text-text-1")}>
            <Icon className={clsx("h-4 w-4", on && "text-accent")} aria-hidden />
            {label}
          </Link>
        );
      })}
    </nav>
  );
}
