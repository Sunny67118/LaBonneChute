import Link from "next/link";
import { requireAdmin } from "@/server/auth";

const LINKS: [string, string][] = [
  ["/admin", "KPI"],
  ["/admin/organisations", "Organisations"],
  ["/admin/lots", "Lots"],
  ["/admin/transactions", "Transactions"],
  ["/admin/litiges", "Litiges"],
  ["/admin/matching", "Matching assisté"],
  ["/admin/referentiels", "Référentiels & tarifs"],
  ["/admin/regions", "Régions"],
  ["/admin/prospects", "CRM prospects"],
  ["/admin/textes", "Textes légaux"],
  ["/admin/audit", "Journal d'audit"],
  ["/admin/emails", "E-mails envoyés"],
];

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <div>
      <nav aria-label="Administration" className="mb-6 flex gap-1 overflow-x-auto rounded-xl border border-border bg-surface p-1">
        {LINKS.map(([href, label]) => (
          <Link key={href} href={href} className="whitespace-nowrap rounded-lg px-3 py-2 text-sm font-medium hover:bg-background">{label}</Link>
        ))}
      </nav>
      {children}
    </div>
  );
}
