"use client";
import dynamic from "next/dynamic";

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  href?: string;
  /** Code matière → couleur du marqueur */
  material?: string;
  color?: string;
  price?: string;
  isNew?: boolean;
}

export interface LotsMapProps {
  points: MapPoint[];
  center?: [number, number];
  radiusKm?: number;
  height?: number | string;
  zoom?: number;
  /** Tracé vendeur → acheteur (fiche lot) */
  route?: [[number, number], [number, number]];
  onSelect?: (id: string) => void;
  selectedId?: string | null;
  className?: string;
}

const Inner = dynamic(() => import("./lots-map-inner"), { ssr: false, loading: () => <div className="skeleton h-full min-h-64 w-full" /> });

/** Carte Leaflet / OpenStreetMap (aucune clé requise), chargée à la demande. */
export function LotsMap(props: LotsMapProps) {
  return <Inner {...props} />;
}
