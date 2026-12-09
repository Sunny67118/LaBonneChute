import Link from "next/link";
import { cookies } from "next/headers";
import { Shield } from "lucide-react";
import { ADMIN_IDLE_MINUTES, requireAdmin } from "@/server/auth";
import { Logo } from "@/components/shell/logo";
import { IdleWarning } from "@/components/shell/idle-warning";
import { AdminNav } from "./admin-nav";
import { AdminProfileMenu } from "./profile-menu";

/** Back-office : même design system, plus dense et plus sobre (peu de mouvement). */
export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const ctx = await requireAdmin();
  const t = (await cookies()).get("lbc_theme")?.value;
  const theme = t === "light" || t === "system" ? t : "dark";
  return (
    <>
      <header className="glass sticky top-0 z-40 border-b border-line">
        <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4">
          <Link href="/admin" className="flex items-center gap-2"><Logo compact /><span className="font-display text-sm font-bold">Back-office</span></Link>
          <span className="inline-flex items-center gap-1 rounded-full border border-line px-2 py-0.5 text-[11px] font-semibold text-text-2"><Shield className="h-3 w-3" aria-hidden /> Équipe</span>
          <AdminProfileMenu name={ctx.user.full_name ?? ""} email={ctx.user.email} theme={theme} />
        </div>
      </header>
      <main id="contenu" className="mx-auto w-full max-w-7xl flex-1 px-4 py-6">
        <AdminNav />
        {children}
      </main>
      <IdleWarning minutes={ADMIN_IDLE_MINUTES} />
    </>
  );
}
