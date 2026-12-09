import QRCode from "qrcode";
import { Camera } from "lucide-react";
import { requireOrg } from "@/server/auth";

export default async function Page() {
  const ctx = await requireOrg();
  const url = `${process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000"}/declarer/qr/${ctx.org.qr_token}`;
  const svg = await QRCode.toString(url, { type: "svg", margin: 1, width: 360 });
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
