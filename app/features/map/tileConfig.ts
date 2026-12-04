export type MapTileProvider =
  | "carto"
  | "osm"
  | "maptiler"
  | "stadia"
  | "mapbox"
  | "geoapify"
  | "custom";

export interface MapTileRuntimeConfig {
  provider?: string | null;
  apiKey?: string | null;
  tileUrl?: string | null;
  tileUrlLight?: string | null;
  attribution?: string | null;
}

export interface ResolvedMapTileConfig {
  provider: MapTileProvider;
  url: string;
  attribution: string;
  maxZoom: number;
  subdomains?: string;
  usedFallback: boolean;
}

const KNOWN_PROVIDERS = new Set<MapTileProvider>([
  "carto",
  "osm",
  "maptiler",
  "stadia",
  "mapbox",
  "geoapify",
  "custom",
]);

function applyApiKeyTemplate(url: string, apiKey: string): string {
  return url.replace(/\{apiKey\}/gi, encodeURIComponent(apiKey));
}

function resolveOsmFallback(
  attribution: string,
  usedFallback: boolean,
): ResolvedMapTileConfig {
  return {
    provider: "osm",
    url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
    attribution: attribution || "&copy; OpenStreetMap contributors",
    maxZoom: 19,
    usedFallback,
  };
}

/**
 * Resolves the Leaflet raster tile layer URL and attribution using default
 * light map styling regardless of app theme, falling back to keyless OpenStreetMap tiles
 * if no API key is configured.
 */
export function resolveMapTileConfig(
  config: MapTileRuntimeConfig = {},
): ResolvedMapTileConfig {
  const rawProvider = (config.provider ?? "").trim().toLowerCase();
  const apiKey = (config.apiKey ?? "").trim();
  const customUrl = (config.tileUrl ?? config.tileUrlLight ?? "").trim();
  const attribution = (config.attribution ?? "").trim();

  if ((rawProvider === "custom" || customUrl.length > 0) && customUrl.length > 0) {
    return {
      provider: "custom",
      url: applyApiKeyTemplate(customUrl, apiKey),
      attribution: attribution || "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      usedFallback: false,
    };
  }

  let provider: MapTileProvider;
  if (KNOWN_PROVIDERS.has(rawProvider as MapTileProvider) && rawProvider !== "custom") {
    provider = rawProvider as MapTileProvider;
  } else if (rawProvider.length === 0 && apiKey.length > 0) {
    provider = apiKey.startsWith("pk.") ? "mapbox" : "maptiler";
  } else {
    provider = "osm";
  }

  if (provider === "osm") {
    return resolveOsmFallback(attribution, false);
  }

  if (!apiKey) {
    return resolveOsmFallback(attribution, true);
  }

  const encodedKey = encodeURIComponent(apiKey);

  switch (provider) {
    case "carto":
      return {
        provider: "carto",
        url: `https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=${encodedKey}`,
        attribution: attribution || "&copy; OpenStreetMap &copy; CARTO",
        maxZoom: 19,
        subdomains: "abcd",
        usedFallback: false,
      };
    case "maptiler":
      return {
        provider: "maptiler",
        url: `https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}{r}.png?key=${encodedKey}`,
        attribution: attribution || "&copy; MapTiler &copy; OpenStreetMap contributors",
        maxZoom: 20,
        usedFallback: false,
      };
    case "stadia":
      return {
        provider: "stadia",
        url: `https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.png?api_key=${encodedKey}`,
        attribution: attribution || "&copy; Stadia Maps &copy; OpenMapTiles &copy; OpenStreetMap contributors",
        maxZoom: 20,
        usedFallback: false,
      };
    case "mapbox":
      return {
        provider: "mapbox",
        url: `https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}{r}?access_token=${encodedKey}`,
        attribution: attribution || "&copy; Mapbox &copy; OpenStreetMap contributors",
        maxZoom: 20,
        usedFallback: false,
      };
    case "geoapify":
      return {
        provider: "geoapify",
        url: `https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=${encodedKey}`,
        attribution: attribution || "&copy; Geoapify &copy; OpenStreetMap contributors",
        maxZoom: 20,
        usedFallback: false,
      };
    default:
      return resolveOsmFallback(attribution, true);
  }
}
