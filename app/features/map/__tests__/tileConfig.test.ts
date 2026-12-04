import { describe, expect, it } from "vitest";
import { resolveMapTileConfig } from "../tileConfig";

describe("resolveMapTileConfig", () => {
  it("falls back to keyless OpenStreetMap light tiles by default", () => {
    const cfg = resolveMapTileConfig();
    expect(cfg).toEqual({
      provider: "osm",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      usedFallback: false,
    });
  });

  it("supports keyed carto tiles with ?key= and subdomains", () => {
    const cfg = resolveMapTileConfig({
      provider: "carto",
      apiKey: "carto key+1",
    });
    expect(cfg).toEqual({
      provider: "carto",
      url: "https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}{r}.png?key=carto%20key%2B1",
      attribution: "&copy; OpenStreetMap &copy; CARTO",
      maxZoom: 19,
      subdomains: "abcd",
      usedFallback: false,
    });
  });

  it("builds keyed light URLs for maptiler, stadia, mapbox, and geoapify", () => {
    const maptiler = resolveMapTileConfig({
      provider: "maptiler",
      apiKey: "mt key+1",
    });
    expect(maptiler.provider).toBe("maptiler");
    expect(maptiler.url).toBe(
      "https://api.maptiler.com/maps/streets-v2/256/{z}/{x}/{y}{r}.png?key=mt%20key%2B1",
    );
    expect(maptiler.maxZoom).toBe(20);
    expect(maptiler.usedFallback).toBe(false);

    const stadia = resolveMapTileConfig({
      provider: "stadia",
      apiKey: "st_key",
    });
    expect(stadia.url).toBe(
      "https://tiles.stadiamaps.com/tiles/osm_bright/{z}/{x}/{y}{r}.png?api_key=st_key",
    );

    const mapbox = resolveMapTileConfig({
      provider: "mapbox",
      apiKey: "pk.test123",
    });
    expect(mapbox.url).toBe(
      "https://api.mapbox.com/styles/v1/mapbox/streets-v12/tiles/256/{z}/{x}/{y}{r}?access_token=pk.test123",
    );

    const geoapify = resolveMapTileConfig({
      provider: "geoapify",
      apiKey: "geo_key",
    });
    expect(geoapify.url).toBe(
      "https://maps.geoapify.com/v1/tile/osm-bright/{z}/{x}/{y}.png?apiKey=geo_key",
    );
  });

  it("auto-detects mapbox vs maptiler when provider is blank and apiKey is provided", () => {
    const mapbox = resolveMapTileConfig({ apiKey: "pk.eyJ1Ijoi..." });
    expect(mapbox.provider).toBe("mapbox");
    expect(mapbox.url).toContain("access_token=pk.eyJ1Ijoi...");

    const maptiler = resolveMapTileConfig({ apiKey: "abc123xyz" });
    expect(maptiler.provider).toBe("maptiler");
    expect(maptiler.url).toContain("key=abc123xyz");
  });

  it("gracefully falls back to OpenStreetMap when a keyed provider has an empty apiKey", () => {
    const cartoMissing = resolveMapTileConfig({ provider: "carto", apiKey: "   " });
    expect(cartoMissing).toEqual({
      provider: "osm",
      url: "https://tile.openstreetmap.org/{z}/{x}/{y}.png",
      attribution: "&copy; OpenStreetMap contributors",
      maxZoom: 19,
      usedFallback: true,
    });

    const maptilerMissing = resolveMapTileConfig({ provider: "maptiler", apiKey: "" });
    expect(maptilerMissing.provider).toBe("osm");
    expect(maptilerMissing.usedFallback).toBe(true);
  });

  it("supports custom tileUrl and tileUrlLight fallback with {apiKey} substitution", () => {
    const fromTileUrl = resolveMapTileConfig({
      provider: "custom",
      apiKey: "k+1",
      tileUrl: "https://tiles.example.ch/day/{z}/{x}/{y}.png?token={apiKey}",
      attribution: "&copy; Example Maps",
    });
    expect(fromTileUrl).toEqual({
      provider: "custom",
      url: "https://tiles.example.ch/day/{z}/{x}/{y}.png?token=k%2B1",
      attribution: "&copy; Example Maps",
      maxZoom: 19,
      usedFallback: false,
    });

    const fromLegacyLight = resolveMapTileConfig({
      apiKey: "secret",
      tileUrlLight: "https://tiles.example.ch/light/{z}/{x}/{y}.png?key={APIKEY}",
    });
    expect(fromLegacyLight.provider).toBe("custom");
    expect(fromLegacyLight.url).toBe("https://tiles.example.ch/light/{z}/{x}/{y}.png?key=secret");
    expect(fromLegacyLight.attribution).toBe("&copy; OpenStreetMap contributors");
  });
});
