import Link from "next/link";
import { ArrowLeft, Shield } from "lucide-react";
import { requireAdmin } from "@/server/auth";
import { Logo } from "@/components/shell/logo";
import { AdminNav } from "./admin-nav";

/** Back-office : même design system, plus dense et plus sobre (peu de mouvement). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  await requireAdmin();
  return (
    <>
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Link href="/admin" className="flex items-center gap-2"><Logo compact /><span className="font-display text-sm font-bold">Back-office</span></Link>
          <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-text-2"><Shield className="h-3 w-3" aria-hidden /> Équipe</span>
          <Link href="/app" className="ml-auto inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-sm text-text-2 hover:bg-bg-3 hover:text-text-1"><ArrowLeft className="h-4 w-4" aria-hidden /> Mon espace</Link>
        </div>
      </header>
      <main id="contenu" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <AdminNav />
        {children}
      </main>
    </>
  );
}
