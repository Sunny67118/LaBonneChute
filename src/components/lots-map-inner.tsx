"use client";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { useEffect, useMemo, useRef, useState } from "react";
import { MapContainer, TileLayer, Marker, Circle, Polyline, Popup, useMap } from "react-leaflet";
import type { LotsMapProps, MapPoint } from "./lots-map";

const matColor = (p: MapPoint) => p.color ?? `var(--mat-${p.material ?? "autre"}, var(--mat-autre))`;

function icon(p: MapPoint, i: number, selected: boolean) {
  const size = selected ? 22 : 16;
  return L.divIcon({
    className: "",
    iconSize: [size, size],
    iconAnchor: [size / 2, size / 2],
    html: `<span class="lbc-marker${p.isNew ? " pulse-ring" : ""}" style="animation-delay:${Math.min(i, 12) * 40}ms;display:block;width:${size}px;height:${size}px;border-radius:999px;background:${matColor(p)};border:2px solid var(--bg-0);box-shadow:0 0 0 ${selected ? 4 : 2}px color-mix(in oklab, ${matColor(p)} 45%, transparent)"></span>`,
  });
}

/** Cercle de rayon qui s'anime quand la distance change. */
function AnimatedRadius({ center, radiusKm }: { center: [number, number]; radiusKm: number }) {
  const ref = useRef<L.Circle>(null);
  const from = useRef(radiusKm);
  const [initialRadius] = useState(radiusKm);
  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const start = performance.now();
    const a = from.current * 1000;
    const b = radiusKm * 1000;
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let raf = 0;
    const tick = (t: number) => {
      const k = reduce ? 1 : Math.min(1, (t - start) / 420);
      const e = 1 - Math.pow(1 - k, 3);
      c.setRadius(a + (b - a) * e);
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = radiusKm;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [radiusKm]);
  return <Circle ref={ref} center={center} radius={initialRadius * 1000} pathOptions={{ color: "var(--accent)", weight: 1.5, dashArray: "6 6", fillColor: "var(--accent)", fillOpacity: 0.06 }} />;
}

function FitRoute({ route }: { route?: [[number, number], [number, number]] }) {
  const map = useMap();
  useEffect(() => {
    if (route) map.fitBounds(L.latLngBounds(route), { padding: [40, 40] });
  }, [map, route]);
  return null;
}

export default function LotsMapInner({ points, center, radiusKm, height = 420, zoom = 9, route, onSelect, selectedId, className }: LotsMapProps) {
  const c: [number, number] = center ?? (points[0] ? [points[0].lat, points[0].lng] : [48.3, 7.5]);
  const icons = useMemo(() => points.map((p, i) => icon(p, i, p.id === selectedId)), [points, selectedId]);
  return (
    <div style={{ height }} className={className ?? "overflow-hidden rounded-[16px] border border-line"}>
      <MapContainer center={c} zoom={zoom} style={{ height: "100%", width: "100%" }} scrollWheelZoom={false} attributionControl>
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        {center && radiusKm != null && <AnimatedRadius center={center} radiusKm={radiusKm} />}
        {route && (
          <>
            <FitRoute route={route} />
            <Polyline positions={route} pathOptions={{ color: "var(--accent)", weight: 3, dashArray: "8 8", className: "lbc-route" }} />
          </>
        )}
        {points.map((p, i) => (
          <Marker key={p.id} position={[p.lat, p.lng]} icon={icons[i]} eventHandlers={onSelect ? { click: () => onSelect(p.id) } : undefined} title={p.label}>
            {!onSelect && (
              <Popup>
                {p.href ? <a href={p.href}>{p.label}</a> : p.label}
                {p.price && <div style={{ fontWeight: 700 }}>{p.price}</div>}
              </Popup>
            )}
          </Marker>
        ))}
      </MapContainer>
    </div>
  );
}
