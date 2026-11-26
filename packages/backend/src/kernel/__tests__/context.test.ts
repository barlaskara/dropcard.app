import { describe, expect, it } from "vitest";
import { extractBearerToken, extractDeviceSessionToken } from "../context";

describe("backend kernel context helpers", () => {
  it("prefers X-Device-Session header over mb_device cookie for mobile clients", () => {
    expect(
      extractDeviceSessionToken({
        headerToken: "  mobile-token-123  ",
        cookieToken: "cookie-token-456",
      }),
    ).toBe("mobile-token-123");
  });

  it("falls back to cookie when header is absent or blank", () => {
    expect(
      extractDeviceSessionToken({
        headerToken: "   ",
        cookieToken: "cookie-token-456",
      }),
    ).toBe("cookie-token-456");

    expect(extractDeviceSessionToken({})).toBeNull();
  });

  it("extracts Bearer tokens strictly", () => {
    expect(extractBearerToken("Bearer abc.def.ghi")).toBe("abc.def.ghi");
    expect(extractBearerToken("Bearer   ")).toBeNull();
    expect(extractBearerToken("Basic xyz")).toBeNull();
    expect(extractBearerToken(null)).toBeNull();
  });
});
