import { describe, expect, it, vi } from "vitest";
import {
  InMemoryGeocoder,
  LocationService,
  OsmGeocoderAdapter,
} from "../index";

describe("LocationService & OsmGeocoderAdapter", () => {
  it("returns empty results for short or invalid queries via InMemoryGeocoder", async () => {
    const geocoder = new InMemoryGeocoder();
    geocoder.seedSuggestions([
      {
        id: "1",
        label: "Lindenhof",
        subtitle: "Zurich, Switzerland",
        lat: 47.372,
        lng: 8.541,
      },
    ]);
    const service = new LocationService(geocoder);

    expect(await service.search({ query: "a" })).toEqual({ results: [] });
    expect(await service.search({ query: "Linden" })).toEqual({
      results: [
        {
          id: "1",
          label: "Lindenhof",
          subtitle: "Zurich, Switzerland",
          lat: 47.372,
          lng: 8.541,
        },
      ],
    });

    geocoder.seedReverseLabel("Lindenhof, Altstadt");
    expect(await service.reverse({ lat: 47.372, lng: 8.541 })).toEqual({
      label: "Lindenhof, Altstadt",
    });
    expect(await service.reverse({ lat: 999, lng: 0 })).toEqual({ label: null });
  });

  it("dedupes Photon results and falls back to Nominatim when Photon fails", async () => {
    const photonFetch = vi.fn().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          features: [
            {
              geometry: { coordinates: [8.541, 47.372] },
              properties: {
                osm_id: 10,
                osm_type: "N",
                name: "Blue Bottle",
                street: "Bahnhofstrasse",
                city: "Zurich",
              },
            },
            {
              geometry: { coordinates: [8.542, 47.373] },
              properties: {
                osm_id: 11,
                osm_type: "N",
                name: "Blue Bottle",
                street: "Bahnhofstrasse",
                city: "Zurich",
              },
            },
          ],
        }),
        { status: 200 },
      ),
    );

    const adapter1 = new OsmGeocoderAdapter({ fetchImpl: photonFetch as typeof fetch });
    const res1 = await adapter1.search({ query: "Blue Bottle" });
    expect(res1).toHaveLength(1);
    expect(res1[0]!.label).toBe("Blue Bottle");
    expect(photonFetch).toHaveBeenCalledTimes(1);

    const fallbackFetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("Photon down"))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify([
            {
              place_id: 99,
              lat: "47.372",
              lon: "8.541",
              name: "Paradeplatz",
              address: { city: "Zurich", country: "Switzerland" },
            },
          ]),
          { status: 200 },
        ),
      );

    const adapter2 = new OsmGeocoderAdapter({ fetchImpl: fallbackFetch as typeof fetch });
    const res2 = await adapter2.search({ query: "Paradeplatz" });
    expect(res2).toHaveLength(1);
    expect(res2[0]!.id).toContain("nom-99");
    expect(res2[0]!.label).toBe("Paradeplatz");
  });

  it("truncates reverse labels to 60 chars and falls back from Nominatim to Photon", async () => {
    const reverseFetch = vi
      .fn()
      .mockResolvedValueOnce(new Response("error", { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            features: [
              {
                properties: {
                  name: "A Very Long Coffee House Name That Keeps Going On And On",
                  city: "Zurich",
                },
              },
            ],
          }),
          { status: 200 },
        ),
      );

    const adapter = new OsmGeocoderAdapter({ fetchImpl: reverseFetch as typeof fetch });
    const label = await adapter.reverse({ lat: 47.372, lng: 8.541 });
    expect(label).not.toBeNull();
    expect(label!.length).toBeLessThanOrEqual(60);
    expect(reverseFetch).toHaveBeenCalledTimes(2);
  });
});
