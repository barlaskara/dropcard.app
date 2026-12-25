import { describe, expect, it } from "vitest";
import { evaluatePlaneIsolationPolicy } from "../plane-isolation";

describe("server-side plane isolation policy", () => {
  it("allows cross-plane API calls in local/non-production mode", () => {
    expect(
      evaluatePlaneIsolationPolicy({
        path: "/api/console/overview",
        host: "localhost:3000",
        isProduction: false,
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluatePlaneIsolationPolicy({
        path: "/api/host-portal/org/get",
        host: "dropnote.ch",
        isProduction: false,
      }),
    ).toEqual({ allowed: true });
  });

  it("blocks /api/console* and /api/console-auth* off console hostnames in production", () => {
    for (const host of ["dropnote.ch", "www.dropnote.ch", "host.dropnote.ch"]) {
      expect(
        evaluatePlaneIsolationPolicy({
          path: "/api/console/overview",
          host,
          isProduction: true,
        }),
      ).toEqual({ allowed: false });

      expect(
        evaluatePlaneIsolationPolicy({
          path: "/api/console-auth/session",
          host,
          isProduction: true,
        }),
      ).toEqual({ allowed: false });
    }

    expect(
      evaluatePlaneIsolationPolicy({
        path: "/api/console/overview",
        host: "console.dropnote.ch",
        isProduction: true,
      }),
    ).toEqual({ allowed: true });
  });

  it("blocks /api/host-portal* and /api/host-auth* off host hostnames in production", () => {
    for (const host of ["dropnote.ch", "console.dropnote.ch"]) {
      expect(
        evaluatePlaneIsolationPolicy({
          path: "/api/host-portal/org/get",
          host,
          isProduction: true,
        }),
      ).toEqual({ allowed: false });

      expect(
        evaluatePlaneIsolationPolicy({
          path: "/api/host-auth/session",
          host,
          isProduction: true,
        }),
      ).toEqual({ allowed: false });
    }

    expect(
      evaluatePlaneIsolationPolicy({
        path: "/api/host-portal/org/get",
        host: "host.dropnote.ch",
        isProduction: true,
      }),
    ).toEqual({ allowed: true });
  });

  it("leaves consumer/shared API routes accessible on all planes", () => {
    expect(
      evaluatePlaneIsolationPolicy({
        path: "/api/health",
        host: "console.dropnote.ch",
        isProduction: true,
      }),
    ).toEqual({ allowed: true });
  });
});
