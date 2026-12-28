import { describe, expect, it } from "vitest";
import { isDatabaseUnavailableError } from "../db";
import { resolveClientIpFromHeaders } from "../validate";
import { detectImageMimeFromBytes } from "../storage";

describe("isDatabaseUnavailableError", () => {
  it("recognizes PostgreSQL availability/timeout codes including nested causes", () => {
    expect(isDatabaseUnavailableError({ code: "08006" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "53300" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "57014" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "55P03" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "40001" })).toBe(true);
    expect(isDatabaseUnavailableError({ code: "40P01" })).toBe(true);
    expect(isDatabaseUnavailableError({ message: "outer", cause: { code: "ECONNREFUSED" } })).toBe(
      true,
    );
    expect(
      isDatabaseUnavailableError(new Error("timeout exceeded when trying to connect")),
    ).toBe(true);
    expect(
      isDatabaseUnavailableError(new Error("Connection terminated unexpectedly")),
    ).toBe(true);
    expect(
      isDatabaseUnavailableError({
        code: "XX000",
        message:
          "(EMAXCONNSESSION) max clients reached in session mode - max clients are limited to pool_size: 15",
      }),
    ).toBe(true);
    expect(
      isDatabaseUnavailableError({
        message: "outer",
        cause: { code: "XX000", message: "MaxClientsInSessionMode: max clients reached" },
      }),
    ).toBe(true);
    expect(isDatabaseUnavailableError(new Error("max client connections reached"))).toBe(true);
  });

  it("does not misclassify ordinary auth or validation errors as DB outages", () => {
    expect(isDatabaseUnavailableError(new Error("Invalid session token"))).toBe(false);
    expect(isDatabaseUnavailableError({ code: "23505", message: "duplicate key" })).toBe(false);
    expect(isDatabaseUnavailableError({ code: "XX000", message: "some internal error" })).toBe(
      false,
    );
    expect(isDatabaseUnavailableError(null)).toBe(false);
  });
});

describe("resolveClientIpFromHeaders", () => {
  it("ignores spoofed forwarded headers when trustProxy is false", () => {
    const ip = resolveClientIpFromHeaders({
      headers: {
        "cf-connecting-ip": "1.2.3.4",
        "x-forwarded-for": "5.6.7.8, 9.10.11.12",
        "x-real-ip": "13.14.15.16",
      },
      socketIp: "192.0.2.50",
      trustProxy: false,
    });
    expect(ip).toBe("192.0.2.50");
  });

  it("returns unknown when trustProxy is false and socketIp is absent", () => {
    const ip = resolveClientIpFromHeaders({
      headers: { "x-forwarded-for": "5.6.7.8" },
      socketIp: null,
      trustProxy: false,
    });
    expect(ip).toBe("unknown");
  });

  it("honors proxy headers in priority order when trustProxy is true", () => {
    expect(
      resolveClientIpFromHeaders({
        headers: {
          "cf-connecting-ip": "198.51.100.1",
          "x-forwarded-for": "203.0.113.5, 10.0.0.1",
        },
        socketIp: "127.0.0.1",
        trustProxy: true,
      }),
    ).toBe("198.51.100.1");

    expect(
      resolveClientIpFromHeaders({
        headers: {
          "x-forwarded-for": "203.0.113.5, 10.0.0.1",
        },
        socketIp: "127.0.0.1",
        trustProxy: true,
      }),
    ).toBe("203.0.113.5");
  });
});

describe("detectImageMimeFromBytes", () => {
  it("detects valid JPEG, PNG, and WebP headers", () => {
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1]);
    const png = new Uint8Array([
      0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13,
    ]);
    const webp = new Uint8Array([
      0x52, 0x49, 0x46, 0x46, 0x24, 0, 0, 0, 0x57, 0x45, 0x42, 0x50,
    ]);

    expect(detectImageMimeFromBytes(jpeg)).toBe("image/jpeg");
    expect(detectImageMimeFromBytes(png)).toBe("image/png");
    expect(detectImageMimeFromBytes(webp)).toBe("image/webp");
  });

  it("rejects spoofed text, SVG, and truncated payloads", () => {
    const svg = new TextEncoder().encode("<svg xmlns='http://www.w3.org/2000/svg'></svg>");
    expect(detectImageMimeFromBytes(svg)).toBeNull();
    expect(detectImageMimeFromBytes(new Uint8Array([0xff, 0xd8, 0xff]))).toBeNull();
  });
});
