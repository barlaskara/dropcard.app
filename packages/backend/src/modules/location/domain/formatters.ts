import type { LocationSuggestion } from "@dropnote/contracts";

export interface PhotonFeature {
  geometry?: { coordinates?: [number, number] };
  properties?: {
    osm_id?: number | string;
    osm_type?: string;
    name?: string;
    housenumber?: string;
    street?: string;
    district?: string;
    locality?: string;
    city?: string;
    county?: string;
    state?: string;
    country?: string;
  };
}

export interface NominatimItem {
  place_id?: number | string;
  display_name?: string;
  name?: string;
  lat?: string;
  lon?: string;
  address?: {
    amenity?: string;
    shop?: string;
    building?: string;
    tourism?: string;
    leisure?: string;
    house_number?: string;
    road?: string;
    neighbourhood?: string;
    suburb?: string;
    city?: string;
    town?: string;
    village?: string;
    state?: string;
    country?: string;
  };
}

export function dedupeParts(parts: Array<string | undefined | null>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of parts) {
    const trimmed = raw?.trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function formatPhotonFeature(f: PhotonFeature, idx: number): LocationSuggestion | null {
  const coords = f.geometry?.coordinates;
  if (!coords || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (typeof lat !== "number" || typeof lng !== "number" || !Number.isFinite(lat) || !Number.isFinite(lng)) {
    return null;
  }

  const p = f.properties ?? {};
  const streetLine = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
  const primary = p.name?.trim() || streetLine || p.city?.trim() || p.locality?.trim();
  if (!primary) return null;

  const secondaryParts = dedupeParts([
    p.name?.trim() ? streetLine : undefined,
    p.district,
    p.locality,
    p.city,
    p.state,
    p.country,
  ]).filter((part) => part.toLowerCase() !== primary.toLowerCase());

  return {
    id: `photon-${p.osm_type ?? "x"}-${p.osm_id ?? idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
    label: primary,
    subtitle: secondaryParts.slice(0, 3).join(", "),
    lat,
    lng,
  };
}

export function formatNominatimItem(item: NominatimItem, idx: number): LocationSuggestion | null {
  const lat = Number(item.lat);
  const lng = Number(item.lon);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

  const a = item.address;
  const streetLine = [a?.house_number, a?.road].filter(Boolean).join(" ").trim();
  const placeName =
    item.name?.trim() ||
    a?.amenity ||
    a?.shop ||
    a?.tourism ||
    a?.leisure ||
    a?.building ||
    streetLine ||
    item.display_name?.split(",")[0]?.trim();

  if (!placeName) return null;

  const cityLike = a?.city || a?.town || a?.village;
  const secondaryParts = dedupeParts([
    placeName !== streetLine ? streetLine : undefined,
    a?.neighbourhood || a?.suburb,
    cityLike,
    a?.state,
    a?.country,
  ]).filter((part) => part.toLowerCase() !== placeName.toLowerCase());

  const fallbackSubtitle =
    secondaryParts.length > 0
      ? secondaryParts.slice(0, 3).join(", ")
      : (item.display_name ?? "")
          .split(",")
          .slice(1, 4)
          .map((s) => s.trim())
          .filter(Boolean)
          .join(", ");

  return {
    id: `nom-${item.place_id ?? idx}-${lat.toFixed(5)}-${lng.toFixed(5)}`,
    label: placeName,
    subtitle: fallbackSubtitle,
    lat,
    lng,
  };
}

export function formatReverseNominatim(item: NominatimItem): string | null {
  const a = item.address;
  const streetLine = [a?.house_number, a?.road].filter(Boolean).join(" ").trim();
  const placeName =
    item.name?.trim() ||
    a?.amenity ||
    a?.shop ||
    a?.tourism ||
    a?.leisure ||
    a?.building ||
    streetLine ||
    item.display_name?.split(",")[0]?.trim();
  if (!placeName) return null;

  const sub = a?.neighbourhood || a?.suburb || a?.city || a?.town || a?.village;
  const shortLabel =
    sub && sub.toLowerCase() !== placeName.toLowerCase() ? `${placeName}, ${sub}` : placeName;
  return shortLabel.slice(0, 60);
}

export function formatReversePhoton(
  properties: PhotonFeature["properties"] | undefined,
): string | null {
  if (!properties) return null;
  const streetLine = [properties.housenumber, properties.street].filter(Boolean).join(" ").trim();
  const primary =
    properties.name?.trim() ||
    streetLine ||
    properties.city?.trim() ||
    properties.locality?.trim();
  if (!primary) return null;

  const sub = properties.district || properties.locality || properties.city;
  const shortLabel =
    sub && sub.toLowerCase() !== primary.toLowerCase() ? `${primary}, ${sub}` : primary;
  return shortLabel.slice(0, 60);
}
