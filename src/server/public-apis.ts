import "server-only";
import { assertAllowedHost } from "./net-guard";
import { log } from "./log";

/**
 * APIs publiques françaises, sans clé :
 * - Annuaire des entreprises (recherche-entreprises.api.gouv.fr) pour SIRET → raison sociale, NAF, adresse.
 * - Base Adresse Nationale (api-adresse.data.gouv.fr) pour le géocodage.
 * En cas d'indisponibilité : null → saisie manuelle et validation admin.
 */

export interface CompanyInfo {
  name: string;
  siret: string;
  naf: string | null;
  address: string | null;
  postalCode: string | null;
  city: string | null;
  lat: number | null;
  lng: number | null;
  active: boolean;
}

export function isValidSiret(siret: string) {
  const s = siret.replace(/\s/g, "");
  if (!/^\d{14}$/.test(s)) return false;
  // Clé de Luhn (exception connue : La Poste, 356000000…)
  if (s.startsWith("356000000")) return true;
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = Number(s[13 - i]);
    if (i % 2 === 1) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return sum % 10 === 0;
}

export async function lookupSiret(siret: string): Promise<CompanyInfo | null> {
  const s = siret.replace(/\s/g, "");
  if (process.env.DISABLE_PUBLIC_APIS === "true") return null;
  try {
    assertAllowedHost("https://recherche-entreprises.api.gouv.fr/");
    const res = await fetch(`https://recherche-entreprises.api.gouv.fr/search?q=${s}&page=1&per_page=1`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      results?: {
        nom_complet: string;
        activite_principale?: string;
        matching_etablissements?: { siret: string; adresse?: string; code_postal?: string; libelle_commune?: string; latitude?: string; longitude?: string; etat_administratif?: string; activite_principale?: string }[];
        siege?: { siret: string; adresse?: string; code_postal?: string; libelle_commune?: string; latitude?: string; longitude?: string; etat_administratif?: string };
      }[];
    };
    const r = data.results?.[0];
    if (!r) return null;
    const e = r.matching_etablissements?.find((x) => x.siret === s) ?? (r.siege?.siret === s ? r.siege : undefined);
    if (!e) return null;
    return {
      name: r.nom_complet,
      siret: s,
      naf: ("activite_principale" in e ? (e.activite_principale as string) : undefined) ?? r.activite_principale ?? null,
      address: e.adresse ?? null,
      postalCode: e.code_postal ?? null,
      city: e.libelle_commune ?? null,
      lat: e.latitude ? Number(e.latitude) : null,
      lng: e.longitude ? Number(e.longitude) : null,
      active: e.etat_administratif !== "F",
    };
  } catch (err) {
    log.warn("sirene.lookup_failed", { error: String(err) });
    return null;
  }
}

export async function geocode(address: string): Promise<{ lat: number; lng: number; label: string; city: string; postcode: string } | null> {
  if (!address.trim() || process.env.DISABLE_PUBLIC_APIS === "true") return null;
  try {
    assertAllowedHost("https://api-adresse.data.gouv.fr/");
    const res = await fetch(`https://api-adresse.data.gouv.fr/search/?q=${encodeURIComponent(address)}&limit=1`, { signal: AbortSignal.timeout(5000) });
    if (!res.ok) return null;
    const data = (await res.json()) as { features?: { geometry: { coordinates: [number, number] }; properties: { label: string; city: string; postcode: string } }[] };
    const f = data.features?.[0];
    if (!f) return null;
    return { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1], label: f.properties.label, city: f.properties.city, postcode: f.properties.postcode };
  } catch (err) {
    log.warn("geocode.failed", { error: String(err) });
    return null;
  }
}
