"use client";
import dynamic from "next/dynamic";

export interface MapPoint {
  id: string;
  lat: number;
  lng: number;
  label: string;
  href?: string;
  color?: string;
}

const Inner = dynamic(() => import("./lots-map-inner"), { ssr: false, loading: () => <div className="skeleton h-96 w-full" /> });

/** Carte Leaflet / OpenStreetMap (aucune clé requise). */
export function LotsMap(props: { points: MapPoint[]; center?: [number, number]; radiusKm?: number; height?: number }) {
  return <Inner {...props} />;
}
