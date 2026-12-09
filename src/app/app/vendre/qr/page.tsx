import { canonicalUrl, qrSvg } from "@/server/qr";
import { Camera } from "lucide-react";
import { requireOrg } from "@/server/auth";

export default async function Page() {
  const ctx = await requireOrg();
  // Simple lien public vers la déclaration : la connexion reste obligatoire (aucun jeton dans le QR).
  const svg = await qrSvg(canonicalUrl("/app/vendre/declarer"), 360);
  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-4 rounded-2xl border-4 border-steel bg-white p-8 text-center text-black">
      <p className="flex items-center gap-3 text-3xl font-extrabold"><Camera aria-hidden className="h-8 w-8" /> Une chute à vendre ?</p>
      <p className="text-lg">Scannez, prenez une photo, c&apos;est publié.</p>
      <div dangerouslySetInnerHTML={{ __html: svg }} />
      <p className="font-semibold">{ctx.org.name}</p>
      <p className="text-sm">La Bonne Chute — Vos chutes valent plus.</p>
    </div>
  );
}
