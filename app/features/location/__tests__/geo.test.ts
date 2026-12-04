import { describe, expect, it } from "vitest";
import {
  formatCoordsShort,
  formatLocationSourceBadge,
  haversineMeters,
  isLowAccuracyGps,
} from "../geo";

describe("location geo helpers", () => {
  it("computes haversine distance in meters", () => {
    const dist = haversineMeters(47.3769, 8.5417, 47.3769, 8.543);
    expect(dist).toBeGreaterThan(80);
    expect(dist).toBeLessThan(120);
  });

  it("identifies low-accuracy desktop/Wi-Fi GPS vs manual pins", () => {
    expect(isLowAccuracyGps("gps", 1200)).toBe(true);
    expect(isLowAccuracyGps("gps", 250)).toBe(false);
    expect(isLowAccuracyGps("gps", 45)).toBe(false);
    expect(isLowAccuracyGps("search", 2000)).toBe(false);
    expect(isLowAccuracyGps("map_pin", null)).toBe(false);
  });

  it("formats source badges and short coordinates cleanly", () => {
    expect(formatLocationSourceBadge("map_pin", null)).toBe("Map pin");
    expect(formatLocationSourceBadge("search", null)).toBe("OSM address");
    expect(formatLocationSourceBadge("gps", 42)).toBe("GPS ±42 m");
    expect(formatLocationSourceBadge("gps", 1500)).toBe("Browser GPS ±1.5 km");
    expect(formatLocationSourceBadge(null, null)).toBe("Location unset");
    expect(formatCoordsShort(47.376912, 8.541701)).toBe("47.3769, 8.5417");
  });
});
