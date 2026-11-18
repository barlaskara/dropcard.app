import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

export interface OsmLocationSuggestion {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}

const OSM_HEADERS: Record<string, string> = {
  "User-Agent": "MatchboxApp/1.0 (OpenStreetMap location picker)",
  Accept: "application/json",
  "Accept-Language": "en",
};

interface PhotonFeature {
  geometry?: {
    coordinates?: [number, number];
  };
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
    postcode?: string;
  };
}

interface NominatimItem {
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

function dedupeParts(parts: Array<string | undefined | null>): string[] {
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

function formatPhotonFeature(f: PhotonFeature, idx: number): OsmLocationSuggestion | null {
  const coords = f.geometry?.coordinates;
  if (!coords || coords.length < 2) return null;
  const [lng, lat] = coords;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;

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

function formatNominatimItem(item: NominatimItem, idx: number): OsmLocationSuggestion | null {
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

/**
 * OpenStreetMap open-API address & place autocomplete (Photon primary + Nominatim fallback).
 * No API key required.
 */
export const searchOsmLocations = createServerFn({ method: "GET" })
  .inputValidator(
    z.object({
      query: z.string().trim().min(2).max(120),
      biasLat: z.number().min(-90).max(90).nullable().optional(),
      biasLng: z.number().min(-180).max(180).nullable().optional(),
    }),
  )
  .handler(async ({ data }): Promise<{ results: OsmLocationSuggestion[] }> => {
    const q = data.query.trim();
    if (q.length < 2) return { results: [] };

    // 1. Try Photon (Komoot's OpenStreetMap typeahead API — fast & forgiving for partial queries)
    try {
      const photonUrl = new URL("https://photon.komoot.io/api/");
      photonUrl.searchParams.set("q", q);
      photonUrl.searchParams.set("limit", "6");
      photonUrl.searchParams.set("lang", "en");
      if (typeof data.biasLat === "number" && typeof data.biasLng === "number") {
        photonUrl.searchParams.set("lat", data.biasLat.toFixed(4));
        photonUrl.searchParams.set("lon", data.biasLng.toFixed(4));
      }

      const res = await fetch(photonUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        const json = (await res.json()) as { features?: PhotonFeature[] };
        const seenLabels = new Set<string>();
        const formatted: OsmLocationSuggestion[] = [];
        for (let i = 0; i < (json.features?.length ?? 0); i++) {
          const item = formatPhotonFeature(json.features![i], i);
          if (!item) continue;
          const dedupeKey = `${item.label.toLowerCase()}|${item.subtitle.toLowerCase()}`;
          if (seenLabels.has(dedupeKey)) continue;
          seenLabels.add(dedupeKey);
          formatted.push(item);
        }
        if (formatted.length > 0) {
          return { results: formatted.slice(0, 6) };
        }
      }
    } catch {
      // Fall through to Nominatim
    }

    // 2. Fallback to OpenStreetMap Nominatim search
    try {
      const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
      nomUrl.searchParams.set("q", q);
      nomUrl.searchParams.set("format", "jsonv2");
      nomUrl.searchParams.set("addressdetails", "1");
      nomUrl.searchParams.set("limit", "6");

      const res = await fetch(nomUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const items = (await res.json()) as NominatimItem[];
        const formatted = items
          .map((item, idx) => formatNominatimItem(item, idx))
          .filter((item): item is OsmLocationSuggestion => item !== null);
        return { results: formatted.slice(0, 6) };
      }
    } catch {
      // Ignore network/timeout errors and return empty list gracefully
    }

    return { results: [] };
  });

/**
 * Best-effort OpenStreetMap reverse geocoding to turn GPS coordinates into a short spot name.
 */
export const reverseGeocodeOsm = createServerFn({ method: "GET" })
  .inputValidator(
    z.object({
      lat: z.number().min(-90).max(90),
      lng: z.number().min(-180).max(180),
    }),
  )
  .handler(async ({ data }): Promise<{ label: string | null }> => {
    try {
      const nomUrl = new URL("https://nominatim.openstreetmap.org/reverse");
      nomUrl.searchParams.set("lat", data.lat.toFixed(6));
      nomUrl.searchParams.set("lon", data.lng.toFixed(6));
      nomUrl.searchParams.set("format", "jsonv2");
      nomUrl.searchParams.set("zoom", "17");
      nomUrl.searchParams.set("addressdetails", "1");

      const res = await fetch(nomUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const item = (await res.json()) as NominatimItem;
        const formatted = formatNominatimItem(item, 0);
        if (formatted) {
          const shortLabel = formatted.subtitle
            ? `${formatted.label}, ${formatted.subtitle.split(",")[0].trim()}`
            : formatted.label;
          return { label: shortLabel.slice(0, 60) };
        }
      }
    } catch {
      // Fall through to Photon reverse
    }

    try {
      const photonUrl = new URL("https://photon.komoot.io/reverse");
      photonUrl.searchParams.set("lat", data.lat.toFixed(6));
      photonUrl.searchParams.set("lon", data.lng.toFixed(6));
      photonUrl.searchParams.set("lang", "en");

      const res = await fetch(photonUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(3500),
      });

      if (res.ok) {
        const json = (await res.json()) as { features?: PhotonFeature[] };
        const first = json.features?.[0];
        if (first) {
          const formatted = formatPhotonFeature(first, 0);
          if (formatted) {
            const shortLabel = formatted.subtitle
              ? `${formatted.label}, ${formatted.subtitle.split(",")[0].trim()}`
              : formatted.label;
            return { label: shortLabel.slice(0, 60) };
          }
        }
      }
    } catch {
      // Best-effort only
    }

    return { label: null };
  });
