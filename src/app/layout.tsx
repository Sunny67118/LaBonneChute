import type { Metadata, Viewport } from "next";
import { Inter, Space_Grotesk } from "next/font/google";
import { cookies, headers } from "next/headers";
import { Suspense } from "react";
import "./globals.css";
import { Toaster } from "@/components/toaster";
import { ChutiLauncher } from "@/components/chuti/launcher";

export const dynamic = "force-dynamic";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });
const display = Space_Grotesk({ subsets: ["latin"], variable: "--font-space-grotesk", display: "swap", weight: ["500", "600", "700"] });

export const metadata: Metadata = {
  title: { default: "La Bonne Chute — Vos chutes valent plus", template: "%s · La Bonne Chute" },
  description: "Vendez vos chutes de production propres à un industriel voisin (moins de 50 km), plus cher qu'au recycleur, sans paperasse.",
  manifest: "/manifest.webmanifest",
  metadataBase: new URL(process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"),
  applicationName: "La Bonne Chute",
  appleWebApp: { capable: true, title: "La Bonne Chute", statusBarStyle: "black" },
  openGraph: { type: "website", locale: "fr_FR", siteName: "La Bonne Chute" },
  twitter: { card: "summary_large_image" },
};

export const viewport: Viewport = { themeColor: "#f6f7f8", width: "device-width", initialScale: 1 };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const pref = (await cookies()).get("lbc_theme")?.value;
  const nonce = (await headers()).get("x-nonce") ?? undefined;
  const theme = pref === "dark" || pref === "system" ? pref : "light";
  return (
    <html lang="fr" data-theme={theme} className={`${inter.variable} ${display.variable} h-full antialiased`}>
      <body className="flex min-h-full flex-col">
        <a href="#contenu" className="sr-only focus:not-sr-only focus:fixed focus:left-2 focus:top-2 focus:z-[100] focus:rounded-lg focus:bg-bg-2 focus:p-3">
          Aller au contenu
        </a>
        {children}
        <Suspense fallback={null}>
          <Toaster />
        </Suspense>
        {/* Chuti, l'assistant IA : bouton léger partout, panneau chargé à la demande */}
        <Suspense fallback={null}>
          <ChutiLauncher />
        </Suspense>
        <script
          nonce={nonce}
          dangerouslySetInnerHTML={{
            __html: `if('serviceWorker' in navigator && (location.protocol==='https:'||location.hostname==='localhost')){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js').catch(()=>{}))}`,
          }}
        />
      </body>
    </html>
  );
}
