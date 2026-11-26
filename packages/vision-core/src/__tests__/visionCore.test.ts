import { describe, expect, it } from "vitest";
import {
  bytesToHex,
  checkComplexity,
  hexToBytes,
  packBitmap,
  parseScannedQrPayload,
  unpackBitmap,
} from "../index";

describe("@dropnote/vision-core", () => {
  it("round-trips packBitmap, bytesToHex, hexToBytes, and unpackBitmap", () => {
    const bitmap = new Uint8Array(64 * 64);
    for (let i = 0; i < bitmap.length; i += 5) {
      bitmap[i] = 1;
    }

    const packed = packBitmap(bitmap, 64);
    expect(packed.length).toBe(512);

    const hex = bytesToHex(packed);
    expect(hex.length).toBe(1024);

    const unpacked = unpackBitmap(hexToBytes(hex), 64);
    expect(Array.from(unpacked)).toEqual(Array.from(bitmap));
  });

  it("rejects blank or over-filled bitmaps and accepts valid ink complexity", () => {
    const empty = new Uint8Array(64 * 64);
    expect(checkComplexity(empty, 64).valid).toBe(false);

    const full = new Uint8Array(64 * 64).fill(1);
    expect(checkComplexity(full, 64).valid).toBe(false);

    const balanced = new Uint8Array(64 * 64);
    for (let y = 12; y < 52; y++) {
      for (let x = 12; x < 52; x++) {
        if ((x + y) % 5 === 0) balanced[y * 64 + x] = 1;
      }
    }
    expect(checkComplexity(balanced, 64).valid).toBe(true);
  });

  it("parses DropNote QR URLs and relative paths accurately", () => {
    expect(parseScannedQrPayload("https://dropnote.ch/n/123456")).toEqual({
      kind: "note",
      shortId: "123456",
    });

    expect(parseScannedQrPayload("/s/party-2?name=Main%20Stage&cat=cafe")).toEqual({
      kind: "join",
      poolId: "party-2",
      search: {
        name: "Main Stage",
        cat: "cafe",
        offer: undefined,
        disc: undefined,
        code: undefined,
      },
    });

    expect(parseScannedQrPayload("/join/open-1?cat=invalid")).toEqual({
      kind: "join",
      poolId: "open-1",
      search: {
        name: undefined,
        cat: undefined,
        offer: undefined,
        disc: undefined,
        code: undefined,
      },
    });

    expect(parseScannedQrPayload("")).toBeNull();
    expect(parseScannedQrPayload("https://example.com/unknown/path")).toBeNull();
  });
});
