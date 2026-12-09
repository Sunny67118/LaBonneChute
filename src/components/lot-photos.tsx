import { listLotPhotos, toView } from "@/server/photos";
import { Gallery } from "./gallery";
import { MaterialArt } from "./material-art";
import { materialLabel } from "@/lib/format";

/** Photos d'un lot (galerie responsive) ; illustration de la matière seulement si aucune photo n'existe (anciens lots). */
export async function LotPhotos({ lotId, material, form }: { lotId: string; material: string; form?: string | null }) {
  const photos = (await listLotPhotos(lotId)).map(toView);
  return (
    <Gallery
      lotId={lotId}
      images={photos.map((p) => ({ src: p.url, srcSet: p.srcSet?.webp ?? null, blur: p.blur }))}
      fallback={<MaterialArt material={material} form={form} seed={lotId} label={`${materialLabel(material)}${form ? ` — ${form}` : ""}`} />}
    />
  );
}
