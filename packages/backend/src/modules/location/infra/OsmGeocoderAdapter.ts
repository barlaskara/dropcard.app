import type {
  LocationReverseInput,
  LocationSearchInput,
  LocationSuggestion,
} from "@dropnote/contracts";
import {
  formatNominatimItem,
  formatPhotonFeature,
  formatReverseNominatim,
  formatReversePhoton,
  type NominatimItem,
  type PhotonFeature,
} from "../domain/formatters";
import type { GeocoderPort } from "../ports/GeocoderPort";

const OSM_HEADERS: Record<string, string> = {
  "User-Agent": "MatchboxApp/1.0 (OpenStreetMap location picker)",
  Accept: "application/json",
  "Accept-Language": "en",
};

export interface OsmGeocoderOptions {
  fetchImpl?: typeof globalThis.fetch;
}

export class OsmGeocoderAdapter implements GeocoderPort {
  private readonly fetchImpl: typeof globalThis.fetch;

  constructor(options: OsmGeocoderOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
  }

  async search(input: LocationSearchInput): Promise<LocationSuggestion[]> {
    const q = input.query.trim();
    if (q.length < 2) return [];

    try {
      const photonUrl = new URL("https://photon.komoot.io/api/");
      photonUrl.searchParams.set("q", q);
      photonUrl.searchParams.set("limit", "6");
      photonUrl.searchParams.set("lang", "en");
      if (typeof input.biasLat === "number" && typeof input.biasLng === "number") {
        photonUrl.searchParams.set("lat", input.biasLat.toFixed(4));
        photonUrl.searchParams.set("lon", input.biasLng.toFixed(4));
      }

      const res = await this.fetchImpl(photonUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(4500),
      });

      if (res.ok) {
        const json = (await res.json()) as { features?: PhotonFeature[] };
        const seenLabels = new Set<string>();
        const formatted: LocationSuggestion[] = [];
        for (let i = 0; i < (json.features?.length ?? 0); i++) {
          const item = formatPhotonFeature(json.features![i]!, i);
          if (!item) continue;
          const dedupeKey = `${item.label.toLowerCase()}|${item.subtitle.toLowerCase()}`;
          if (seenLabels.has(dedupeKey)) continue;
          seenLabels.add(dedupeKey);
          formatted.push(item);
        }
        if (formatted.length > 0) {
          return formatted.slice(0, 6);
        }
      }
    } catch {
      // Fall through to Nominatim
    }

    try {
      const nomUrl = new URL("https://nominatim.openstreetmap.org/search");
      nomUrl.searchParams.set("q", q);
      nomUrl.searchParams.set("format", "jsonv2");
      nomUrl.searchParams.set("addressdetails", "1");
      nomUrl.searchParams.set("limit", "6");

      const res = await this.fetchImpl(nomUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(5000),
      });

      if (res.ok) {
        const items = (await res.json()) as NominatimItem[];
        const formatted = items
          .map((item, idx) => formatNominatimItem(item, idx))
          .filter((item): item is LocationSuggestion => item !== null);
        return formatted.slice(0, 6);
      }
    } catch {
      // Best-effort only
    }

    return [];
  }

  async reverse(input: LocationReverseInput): Promise<string | null> {
    try {
      const nomUrl = new URL("https://nominatim.openstreetmap.org/reverse");
      nomUrl.searchParams.set("lat", input.lat.toFixed(6));
      nomUrl.searchParams.set("lon", input.lng.toFixed(6));
      nomUrl.searchParams.set("format", "jsonv2");
      nomUrl.searchParams.set("zoom", "17");
      nomUrl.searchParams.set("addressdetails", "1");

      const res = await this.fetchImpl(nomUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(4000),
      });

      if (res.ok) {
        const item = (await res.json()) as NominatimItem;
        const label = formatReverseNominatim(item);
        if (label) return label;
      }
    } catch {
      // Fall through to Photon
    }

    try {
      const photonUrl = new URL("https://photon.komoot.io/reverse");
      photonUrl.searchParams.set("lat", input.lat.toFixed(6));
      photonUrl.searchParams.set("lon", input.lng.toFixed(6));
      photonUrl.searchParams.set("lang", "en");

      const res = await this.fetchImpl(photonUrl.toString(), {
        headers: OSM_HEADERS,
        signal: AbortSignal.timeout(3500),
      });

      if (res.ok) {
        const json = (await res.json()) as { features?: PhotonFeature[] };
        const label = formatReversePhoton(json.features?.[0]?.properties);
        if (label) return label;
      }
    } catch {
      // Best-effort only
    }

    return null;
  }
}
