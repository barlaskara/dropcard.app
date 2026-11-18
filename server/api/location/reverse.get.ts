import { z } from "zod";

const OSM_HEADERS: Record<string, string> = {
  "User-Agent": "MatchboxApp/1.0 (OpenStreetMap location picker)",
  Accept: "application/json",
  "Accept-Language": "en",
};

const querySchema = z.object({
  lat: z.coerce.number().min(-90).max(90),
  lng: z.coerce.number().min(-180).max(180),
});

export default defineEventHandler(async (event): Promise<{ label: string | null }> => {
  const parsed = querySchema.safeParse(getQuery(event));
  if (!parsed.success) return { label: null };
  const data = parsed.data;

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
      const item = (await res.json()) as {
        name?: string;
        display_name?: string;
        address?: Record<string, string | undefined>;
      };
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
      if (placeName) {
        const sub = a?.neighbourhood || a?.suburb || a?.city || a?.town || a?.village;
        const shortLabel =
          sub && sub.toLowerCase() !== placeName.toLowerCase() ? `${placeName}, ${sub}` : placeName;
        return { label: shortLabel.slice(0, 60) };
      }
    }
  } catch {
    // Fall through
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
      const json = (await res.json()) as {
        features?: Array<{ properties?: Record<string, string | undefined> }>;
      };
      const p = json.features?.[0]?.properties;
      if (p) {
        const streetLine = [p.housenumber, p.street].filter(Boolean).join(" ").trim();
        const primary = p.name?.trim() || streetLine || p.city?.trim() || p.locality?.trim();
        if (primary) {
          const sub = p.district || p.locality || p.city;
          const shortLabel =
            sub && sub.toLowerCase() !== primary.toLowerCase() ? `${primary}, ${sub}` : primary;
          return { label: shortLabel.slice(0, 60) };
        }
      }
    }
  } catch {
    // Best-effort only
  }

  return { label: null };
});
