import { describe, expect, it, vi } from "vitest";
import { OsmGeocoderAdapter } from "../infra/OsmGeocoderAdapter";

function makePhotonResponse(label: string, lat = 47.3779, lng = 8.5402): Response {
  return new Response(
    JSON.stringify({
      features: [
        {
          geometry: { coordinates: [lng, lat] },
          properties: { name: label, city: "Zurich", country: "Switzerland" },
        },
      ],
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

function makeNominatimReverseResponse(road: string, city = "Zurich"): Response {
  return new Response(
    JSON.stringify({
      address: { road, city },
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

describe("OsmGeocoderAdapter", () => {
  it("sends a compliant DropNote User-Agent, caches searches, and expires after TTL", async () => {
    let nowMs = 1_700_000_000_000;
    const fetchMock = vi.fn<typeof fetch>(async () => makePhotonResponse("Zurich HB"));
    const adapter = new OsmGeocoderAdapter({
      fetchImpl: fetchMock,
      now: () => nowMs,
      searchTtlMs: 10_000,
    });

    const first = await adapter.search({ query: "Zurich HB", biasLat: 47.377, biasLng: 8.54 });
    const second = await adapter.search({ query: "  zurich hb ", biasLat: 47.378, biasLng: 8.541 });

    expect(first).toHaveLength(1);
    expect(second).toEqual(first);
    expect(fetchMock).toHaveBeenCalledTimes(1);

    const headers = fetchMock.mock.calls[0]?.[1]?.headers as Record<string, string> | undefined;
    expect(headers?.["User-Agent"]).toContain("DropNote/");
    expect(headers?.["User-Agent"]).toContain("dropnote.ch");

    // Advance past TTL -> refetches
    nowMs += 10_001;
    await adapter.search({ query: "Zurich HB", biasLat: 47.377, biasLng: 8.54 });
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it("coalesces nearby (~110m) and concurrent reverse lookups into one upstream call", async () => {
    let release!: () => void;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    const fetchMock = vi.fn<typeof fetch>(async () => {
      await gate;
      return makeNominatimReverseResponse("Bahnhofstrasse");
    });

    const adapter = new OsmGeocoderAdapter({ fetchImpl: fetchMock });

    // Both round to "47.378,8.540"
    const p1 = adapter.reverse({ lat: 47.3779, lng: 8.5401 });
    const p2 = adapter.reverse({ lat: 47.3781, lng: 8.5403 });
    release();

    const [r1, r2] = await Promise.all([p1, p2]);
    expect(r1).toBe("Bahnhofstrasse, Zurich");
    expect(r2).toBe(r1);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it("caches empty results briefly (negativeTtlMs) and evicts LRU entries past maxEntries", async () => {
    let nowMs = 1_700_000_000_000;
    const fetchMock = vi.fn<typeof fetch>(async () =>
      new Response(JSON.stringify({ features: [] }), {
        status: 200,
        headers: { "content-type": "application/json" },
      }),
    );

    const adapter = new OsmGeocoderAdapter({
      fetchImpl: fetchMock,
      now: () => nowMs,
      searchTtlMs: 60_000,
      negativeTtlMs: 2_000,
      maxEntries: 2,
    });

    expect(await adapter.search({ query: "nowhere-place" })).toEqual([]);
    expect(await adapter.search({ query: "nowhere-place" })).toEqual([]);
    // Photon + Nominatim empty => 2 calls on first lookup, 0 on cached hit
    expect(fetchMock).toHaveBeenCalledTimes(2);

    nowMs += 2_001;
    await adapter.search({ query: "nowhere-place" });
    expect(fetchMock).toHaveBeenCalledTimes(4);

    // LRU bound check: maxEntries=2 -> inserting 2 more evicts the oldest
    await adapter.search({ query: "alpha-city" });
    await adapter.search({ query: "beta-city" });
    const callsBeforeEvictCheck = fetchMock.mock.calls.length;
    await adapter.search({ query: "beta-city" });
    expect(fetchMock.mock.calls.length).toBe(callsBeforeEvictCheck);
    await adapter.search({ query: "nowhere-place" });
    expect(fetchMock.mock.calls.length).toBe(callsBeforeEvictCheck + 2);
  });
});
