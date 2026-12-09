"use client";
import { useRef } from "react";
import { useRouter } from "next/navigation";
import { PhotoManager, type PhotoView } from "./photo-manager";

/** Gestion des photos d'un lot existant : chaque changement est enregistré, puis la page se rafraîchit. */
export function LotPhotoEditor({ lotId, initial, published }: { lotId: string; initial: PhotoView[]; published: boolean }) {
  const router = useRouter();
  const first = useRef(true);
  return (
    <PhotoManager
      lotId={lotId}
      initial={initial}
      minRequired={published ? 1 : 0}
      onChange={() => {
        if (first.current) {
          first.current = false;
          return;
        }
        router.refresh();
      }}
    />
  );
}
