import { getDb } from "@/server/db";
import { signedUrl } from "@/server/storage";
import { Gallery } from "./gallery";
import { MaterialArt } from "./material-art";
import { materialLabel } from "@/lib/format";

/** Photos d'un lot (galerie) ; illustration de la matière quand aucune photo n'est fournie. */
export async function LotPhotos({ lotId, material, form }: { lotId: string; material: string; form?: string | null }) {
  const db = await getDb();
  const photos = await db.query<{ storage_path: string }>("select storage_path from lot_photos where lot_id = $1 order by position", [lotId]);
  return (
    <Gallery
      lotId={lotId}
      images={photos.map((p) => signedUrl(p.storage_path))}
      fallback={<MaterialArt material={material} form={form} seed={lotId} label={`${materialLabel(material)}${form ? ` — ${form}` : ""}`} />}
    />
  );
}
