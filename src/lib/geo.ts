/** Distance orthodromique en km (même formule que la fonction SQL distance_km). */
export function haversineKm(lat1: number, lng1: number, lat2: number, lng2: number): number {
  const R = 6371.0088;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}

export function isWithinRadius(distanceKm: number, radiusKm: number) {
  return distanceKm <= radiusKm;
}

/** Point situé à `km` kilomètres plein est d'un point donné (utile pour les tests et le seed). */
export function pointEastOf(lat: number, lng: number, km: number) {
  const R = 6371.0088;
  const dLng = (km / (R * Math.cos((lat * Math.PI) / 180))) * (180 / Math.PI);
  return { lat, lng: lng + dLng };
}

/** Floute une position (~1 km) pour l'affichage public avant paiement (anti-contournement). */
export function blurCoordinate(v: number) {
  return Math.round(v * 100) / 100;
}
