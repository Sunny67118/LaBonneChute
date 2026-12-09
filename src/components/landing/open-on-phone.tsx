import { Smartphone } from "lucide-react";
import { canonicalUrl, qrSvg } from "@/server/qr";

/**
 * Encart « Ouvrir sur mon téléphone » (grand écran uniquement) : QR vers l'accueil canonique en HTTPS,
 * sans paramètre ni jeton. Petit logo au centre (≈ 16 % de la largeur, couvert par la correction H).
 */
export async function OpenOnPhone({ compact = false }: { compact?: boolean }) {
  const url = canonicalUrl("/");
  const size = compact ? 132 : 176;
  const svg = await qrSvg(url, size);
  return (
    <aside aria-label="Ouvrir sur mon téléphone" className="hidden items-center gap-5 rounded-2xl border border-line bg-bg-2 p-4 lg:flex" data-testid="open-on-phone">
      <div className="relative shrink-0 rounded-xl bg-white p-1" style={{ width: size + 8, height: size + 8 }}>
        <div data-testid="home-qr" data-url={url} dangerouslySetInnerHTML={{ __html: svg }} />
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src="/brand/logo_la_bonne_chute_black.svg" alt="" aria-hidden className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-sm bg-white p-0.5" style={{ width: Math.round(size * 0.16) }} />
      </div>
      <div className="flex flex-col gap-1">
        <p className="flex items-center gap-2 font-display font-semibold"><Smartphone aria-hidden className="h-4 w-4 text-accent" /> Ouvrir sur mon téléphone</p>
        <p className="text-sm text-text-2">Scannez avec l&apos;appareil photo de votre iPhone : le site s&apos;ouvre, sans taper l&apos;adresse. Pratique pour photographier vos chutes.</p>
        {!compact && <p className="text-xs text-text-3">Lien public vers l&apos;accueil, sans aucun accès à votre compte.</p>}
      </div>
    </aside>
  );
}
