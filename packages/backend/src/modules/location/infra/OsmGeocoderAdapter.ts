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
  "User-Agent": "DropNote/1.0 (https://dropnote.ch; info@dropnote.ch)",
  Accept: "application/json",
  "Accept-Language": "en",
};

const DEFAULT_SEARCH_TTL_MS = 15 * 60 * 1000;
const DEFAULT_REVERSE_TTL_MS = 60 * 60 * 1000;
const DEFAULT_NEGATIVE_TTL_MS = 60 * 1000;
const DEFAULT_MAX_ENTRIES = 1_000;

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

export interface OsmGeocoderOptions {
  fetchImpl?: typeof globalThis.fetch;
  now?: () => number;
  searchTtlMs?: number;
  reverseTtlMs?: number;
  negativeTtlMs?: number;
  maxEntries?: number;
}

export class OsmGeocoderAdapter implements GeocoderPort {
  private readonly fetchImpl: typeof globalThis.fetch;
  private readonly now: () => number;
  private readonly searchTtlMs: number;
  private readonly reverseTtlMs: number;
  private readonly negativeTtlMs: number;
  private readonly maxEntries: number;
  private readonly searchCache = new Map<string, CacheEntry<LocationSuggestion[]>>();
  private readonly reverseCache = new Map<string, CacheEntry<string | null>>();
  private readonly inflightSearch = new Map<string, Promise<LocationSuggestion[]>>();
  private readonly inflightReverse = new Map<string, Promise<string | null>>();

  constructor(options: OsmGeocoderOptions = {}) {
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch;
    this.now = options.now ?? (() => Date.now());
    this.searchTtlMs = Math.max(0, options.searchTtlMs ?? DEFAULT_SEARCH_TTL_MS);
    this.reverseTtlMs = Math.max(0, options.reverseTtlMs ?? DEFAULT_REVERSE_TTL_MS);
    this.negativeTtlMs = Math.max(0, options.negativeTtlMs ?? DEFAULT_NEGATIVE_TTL_MS);
    this.maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_ENTRIES);
  }

  private readCache<T>(cache: Map<string, CacheEntry<T>>, key: string): { hit: true; value: T } | { hit: false } {
    const entry = cache.get(key);
    if (!entry) return { hit: false };
    if (entry.expiresAt <= this.now()) {
      cache.delete(key);
      return { hit: false };
    }
    // Refresh recency for LRU eviction order
    cache.delete(key);
    cache.set(key, entry);
    return { hit: true, value: entry.value };
  }

  private writeCache<T>(cache: Map<string, CacheEntry<T>>, key: string, value: T, ttlMs: number): void {
    if (ttlMs <= 0) return;
    if (cache.has(key)) {
      cache.delete(key);
    }
    cache.set(key, {
      value,
      expiresAt: this.now() + ttlMs,
    });
    while (cache.size > this.maxEntries) {
      const oldestKey = cache.keys().next().value;
      if (oldestKey === undefined) break;
      cache.delete(oldestKey);
    }
  }

  async search(input: LocationSearchInput): Promise<LocationSuggestion[]> {
    const q = input.query.trim();
    if (q.length < 2) return [];

    const biasLatKey = typeof input.biasLat === "number" ? input.biasLat.toFixed(2) : "";
    const biasLngKey = typeof input.biasLng === "number" ? input.biasLng.toFixed(2) : "";
    const cacheKey = `${q.toLowerCase()}|${biasLatKey}|${biasLngKey}`;

    const cached = this.readCache(this.searchCache, cacheKey);
    if (cached.hit) return cached.value;

    const inflight = this.inflightSearch.get(cacheKey);
    if (inflight) return inflight;

    const promise = this.fetchSearchUpstream(q, input.biasLat, input.biasLng)
      .then((results) => {
        const ttl = results.length > 0 ? this.searchTtlMs : this.negativeTtlMs;
        this.writeCache(this.searchCache, cacheKey, results, ttl);
        return results;
      })
      .finally(() => {
        this.inflightSearch.delete(cacheKey);
      });

    this.inflightSearch.set(cacheKey, promise);
    return promise;
  }

  private async fetchSearchUpstream(
    q: string,
    biasLat?: number,
    biasLng?: number,
  ): Promise<LocationSuggestion[]> {
    try {
      const photonUrl = new URL("https://photon.komoot.io/api/");
      photonUrl.searchParams.set("q", q);
      photonUrl.searchParams.set("limit", "6");
      photonUrl.searchParams.set("lang", "en");
      if (typeof biasLat === "number" && typeof biasLng === "number") {
        photonUrl.searchParams.set("lat", biasLat.toFixed(4));
        photonUrl.searchParams.set("lon", biasLng.toFixed(4));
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
    // Round to 3 decimals (~110 m grid) so nearby lookups share cached labels
    const cacheKey = `${input.lat.toFixed(3)},${input.lng.toFixed(3)}`;

    const cached = this.readCache(this.reverseCache, cacheKey);
    if (cached.hit) return cached.value;

    const inflight = this.inflightReverse.get(cacheKey);
    if (inflight) return inflight;

    const promise = this.fetchReverseUpstream(input.lat, input.lng)
      .then((label) => {
        const ttl = label ? this.reverseTtlMs : this.negativeTtlMs;
        this.writeCache(this.reverseCache, cacheKey, label, ttl);
        return label;
      })
      .finally(() => {
        this.inflightReverse.delete(cacheKey);
      });

    this.inflightReverse.set(cacheKey, promise);
    return promise;
  }

  private async fetchReverseUpstream(lat: number, lng: number): Promise<string | null> {
    try {
      const nomUrl = new URL("https://nominatim.openstreetmap.org/reverse");
      nomUrl.searchParams.set("lat", lat.toFixed(6));
      nomUrl.searchParams.set("lon", lng.toFixed(6));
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
      photonUrl.searchParams.set("lat", lat.toFixed(6));
      photonUrl.searchParams.set("lon", lng.toFixed(6));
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
