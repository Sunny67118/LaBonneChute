"use client";
import "leaflet/dist/leaflet.css";
import { MapContainer, TileLayer, CircleMarker, Circle, Popup } from "react-leaflet";
import type { MapPoint } from "./lots-map";

export default function LotsMapInner({ points, center, radiusKm, height = 420 }: { points: MapPoint[]; center?: [number, number]; radiusKm?: number; height?: number }) {
  const c: [number, number] = center ?? (points[0] ? [points[0].lat, points[0].lng] : [48.3, 7.5]);
  return (
    <div style={{ height }} className="overflow-hidden rounded-xl border border-border">
      <MapContainer center={c} zoom={9} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false}>
        <TileLayer attribution='&copy; contributeurs <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {center && radiusKm && <Circle center={center} radius={radiusKm * 1000} pathOptions={{ color: "#1f8a4c", fillOpacity: 0.05 }} />}
        {points.map((p) => (
          <CircleMarker key={p.id} center={[p.lat, p.lng]} radius={8} pathOptions={{ color: p.color ?? "#d9480f", fillOpacity: 0.7 }}>
            <Popup>{p.href ? <a href={p.href}>{p.label}</a> : p.label}</Popup>
          </CircleMarker>
        ))}
      </MapContainer>
    </div>
  );
}
