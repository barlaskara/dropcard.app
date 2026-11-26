import { describe, expect, it } from "vitest";
import {
  hexBitmapSchema,
  locationReverseInputSchema,
  locationSearchInputSchema,
  safeAnonTokenSchema,
  safeHttpUrlSchema,
  safeHttpsUrlSchema,
  safeShortIdSchema,
} from "../index";

describe("@dropnote/contracts schemas", () => {
  it("validates safeAnonTokenSchema", () => {
    expect(safeAnonTokenSchema.safeParse("anon_1234567890abcdef").success).toBe(true);
    expect(safeAnonTokenSchema.safeParse("short").success).toBe(false);
    expect(safeAnonTokenSchema.safeParse("bad token with spaces!").success).toBe(false);
  });

  it("validates safeShortIdSchema", () => {
    expect(safeShortIdSchema.safeParse(" 123456 ").success).toBe(true);
    expect(safeShortIdSchema.safeParse("ab").success).toBe(false);
    expect(safeShortIdSchema.safeParse("12%34").success).toBe(false);
  });

  it("rejects non-http(s) URLs in safeHttpUrlSchema and safeHttpsUrlSchema", () => {
    expect(safeHttpUrlSchema.safeParse("https://dropnote.ch/n/123456").success).toBe(true);
    expect(safeHttpUrlSchema.safeParse("http://localhost:3000").success).toBe(true);
    expect(safeHttpUrlSchema.safeParse("javascript:alert(1)").success).toBe(false);
    expect(safeHttpUrlSchema.safeParse("data:text/html,hi").success).toBe(false);
    expect(safeHttpsUrlSchema.safeParse("http://example.com").success).toBe(false);
    expect(safeHttpsUrlSchema.safeParse("https://push.example.com/sub").success).toBe(true);
  });

  it("accepts 64x64 (1024 hex) and 128x128 (4096 hex) bitmaps only", () => {
    expect(hexBitmapSchema.safeParse("a".repeat(1024)).success).toBe(true);
    expect(hexBitmapSchema.safeParse("F0".repeat(2048)).success).toBe(true);
    expect(hexBitmapSchema.safeParse("a".repeat(512)).success).toBe(false);
    expect(hexBitmapSchema.safeParse("z".repeat(1024)).success).toBe(false);
  });

  it("validates locationSearchInputSchema and locationReverseInputSchema", () => {
    expect(locationSearchInputSchema.safeParse({ query: "a" }).success).toBe(false);
    const searchOk = locationSearchInputSchema.safeParse({
      query: " Zurich HB ",
      biasLat: "47.37",
      biasLng: "8.54",
    });
    expect(searchOk.success).toBe(true);
    if (searchOk.success) {
      expect(searchOk.data.query).toBe("Zurich HB");
      expect(searchOk.data.biasLat).toBe(47.37);
    }

    expect(locationReverseInputSchema.safeParse({ lat: 95, lng: 8 }).success).toBe(false);
    expect(locationReverseInputSchema.safeParse({ lat: "47.37", lng: "8.54" }).success).toBe(true);
  });
});
