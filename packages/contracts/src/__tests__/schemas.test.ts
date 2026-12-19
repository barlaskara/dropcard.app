import { describe, expect, it } from "vitest";
import {
  chatArchiveInputSchema,
  chatBatchLeaveInputSchema,
  hexBitmapSchema,
  jwkSchema,
  locationReverseInputSchema,
  locationSearchInputSchema,
  pushSubscribeInputSchema,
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
    expect(safeAnonTokenSchema.safeParse("device:11111111-1111-4111-8111-111111111111").success).toBe(false);
    expect(safeAnonTokenSchema.safeParse("user:11111111-1111-4111-8111-111111111111").success).toBe(false);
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

  it("validates strict ECDSA P-256 public key in jwkSchema", () => {
    const coord = "A".repeat(43);
    expect(
      jwkSchema.safeParse({
        kty: "EC",
        crv: "P-256",
        x: coord,
        y: coord,
        ext: true,
        key_ops: ["verify"],
      }).success,
    ).toBe(true);

    // Rejects private key component 'd'
    expect(
      jwkSchema.safeParse({
        kty: "EC",
        crv: "P-256",
        x: coord,
        y: coord,
        d: coord,
      }).success,
    ).toBe(false);

    // Rejects wrong curve, wrong kty, or short coords
    expect(
      jwkSchema.safeParse({ kty: "RSA", crv: "P-256", x: coord, y: coord }).success,
    ).toBe(false);
    expect(
      jwkSchema.safeParse({ kty: "EC", crv: "P-384", x: coord, y: coord }).success,
    ).toBe(false);
    expect(
      jwkSchema.safeParse({ kty: "EC", crv: "P-256", x: "short", y: coord }).success,
    ).toBe(false);
  });

  it("validates chatArchiveInputSchema and chatBatchLeaveInputSchema", () => {
    const validUuid = "11111111-1111-4111-8111-111111111111";
    expect(
      chatArchiveInputSchema.safeParse({ chatIds: [validUuid], archived: true }).success,
    ).toBe(true);
    expect(
      chatArchiveInputSchema.safeParse({ chatIds: [], archived: false }).success,
    ).toBe(false);
    expect(
      chatBatchLeaveInputSchema.safeParse({ chatIds: [validUuid] }).success,
    ).toBe(true);
    expect(
      chatBatchLeaveInputSchema.safeParse({ chatIds: ["not-a-uuid"] }).success,
    ).toBe(false);
  });

  it("validates pushSubscribeInputSchema endpoints and cryptographic key lengths", () => {
    const validP256dh = Buffer.alloc(65, 4).toString("base64url");
    const validAuth = Buffer.alloc(16, 7).toString("base64url");

    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://web.push.apple.com/QABCD1234567890",
        p256dh: validP256dh,
        auth: validAuth,
      }).success,
    ).toBe(true);

    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://fcm.googleapis.com/fcm/send/token-12345",
        p256dh: validP256dh,
        auth: validAuth,
      }).success,
    ).toBe(true);

    // Rejects arbitrary SSRF host or plain HTTP
    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://evil.example.com/push/123456",
        p256dh: validP256dh,
        auth: validAuth,
      }).success,
    ).toBe(false);
    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "http://fcm.googleapis.com/fcm/send/token-12345",
        p256dh: validP256dh,
        auth: validAuth,
      }).success,
    ).toBe(false);

    // Rejects malformed p256dh / auth decoded lengths
    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://updates.push.services.mozilla.com/wpush/v2/abc12345",
        p256dh: "shortkey123",
        auth: validAuth,
      }).success,
    ).toBe(false);
    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://updates.push.services.mozilla.com/wpush/v2/abc12345",
        p256dh: validP256dh,
        auth: "short",
      }).success,
    ).toBe(false);

    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://web.push.apple.com/QNEWENDPOINT12345",
        p256dh: validP256dh,
        auth: validAuth,
        oldEndpoint: "https://web.push.apple.com/QOLDENDPOINT12345",
        backgroundRotation: true,
      }).success,
    ).toBe(true);

    expect(
      pushSubscribeInputSchema.safeParse({
        endpoint: "https://web.push.apple.com/QNEWENDPOINT12345",
        p256dh: validP256dh,
        auth: validAuth,
        oldEndpoint: "https://evil.example.com/old-endpoint-123",
        backgroundRotation: true,
      }).success,
    ).toBe(false);
  });
});
