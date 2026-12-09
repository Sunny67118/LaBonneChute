import { getDb } from "@/server/db";
import { signedUrl } from "@/server/storage";
import { MaterialSwatch } from "./status-badges";
import { materialLabel } from "@/lib/format";

export async function LotPhotos({ lotId, material }: { lotId: string; material: string }) {
  const db = await getDb();
  const photos = await db.query<{ storage_path: string }>("select storage_path from lot_photos where lot_id = $1 order by position", [lotId]);
  if (photos.length === 0)
    return (
      <div className="flex h-48 items-center justify-center gap-2 rounded-xl bg-background text-muted">
        <MaterialSwatch material={material} /> {materialLabel(material)} — photos non disponibles (données de démonstration)
      </div>
    );
  return (
    <div className="flex gap-2 overflow-x-auto">
      {photos.map((p, i) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img key={p.storage_path} src={signedUrl(p.storage_path)} alt={`Photo ${i + 1} du lot`} className="h-48 rounded-xl object-cover" />
      ))}
    </div>
  );
}
