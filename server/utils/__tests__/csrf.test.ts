import { describe, expect, it } from "vitest";
import { AUTH_SESSION_COOKIE_NAMES, evaluateCsrfPolicy } from "../csrf";

describe("CSRF policy across consumer, host, and console cookie planes", () => {
  it("recognizes all 3 auth plane cookies (standard and __Secure-)", () => {
    expect(AUTH_SESSION_COOKIE_NAMES).toEqual([
      "better-auth.session_token",
      "__Secure-better-auth.session_token",
      "dn-host.session_token",
      "__Secure-dn-host.session_token",
      "dn-console.session_token",
      "__Secure-dn-console.session_token",
    ]);
  });

  it("blocks cross-origin POST requests carrying any plane session cookie", () => {
    for (const cookieName of AUTH_SESSION_COOKIE_NAMES) {
      const res = evaluateCsrfPolicy({
        path: "/api/spaces/create",
        method: "POST",
        hasDeviceCookie: false,
        authCookieValues: { [cookieName]: "tok_123" },
        originHeader: "https://evil.example",
        expectedOrigin: "https://host.dropnote.ch",
      });
      expect(res).toEqual({
        allowed: false,
        code: "CSRF_ORIGIN_MISMATCH",
        message: "Cross-site request blocked.",
      });
    }
  });

  it("allows same-origin POST requests carrying plane cookies", () => {
    const res = evaluateCsrfPolicy({
      path: "/api/spaces/create",
      method: "POST",
      hasDeviceCookie: false,
      authCookieValues: { "__Secure-dn-host.session_token": "tok_host" },
      secFetchSite: "same-origin",
      originHeader: "https://host.dropnote.ch",
      expectedOrigin: "https://host.dropnote.ch",
    });
    expect(res).toEqual({ allowed: true });
  });

  it("blocks sec-fetch-site: cross-site even without origin header", () => {
    const res = evaluateCsrfPolicy({
      path: "/api/notes/create",
      method: "POST",
      hasDeviceCookie: true,
      authCookieValues: {},
      secFetchSite: "cross-site",
      expectedOrigin: "https://dropnote.ch",
    });
    expect(res).toEqual({
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    });
  });

  it("exempts Bearer and X-Device-Session header requests and safe GET methods", () => {
    expect(
      evaluateCsrfPolicy({
        path: "/api/spaces/create",
        method: "GET",
        hasDeviceCookie: true,
        authCookieValues: {},
        originHeader: "https://evil.example",
        expectedOrigin: "https://dropnote.ch",
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateCsrfPolicy({
        path: "/api/spaces/create",
        method: "POST",
        authorizationHeader: "Bearer native_jwt",
        hasDeviceCookie: true,
        authCookieValues: {},
        originHeader: "https://evil.example",
        expectedOrigin: "https://dropnote.ch",
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateCsrfPolicy({
        path: "/api/spaces/create",
        method: "POST",
        deviceSessionHeader: "dev_tok",
        hasDeviceCookie: true,
        authCookieValues: {},
        originHeader: "https://evil.example",
        expectedOrigin: "https://dropnote.ch",
      }),
    ).toEqual({ allowed: true });
  });

  it("fails closed on Admin Console mutations without Origin/Referer or Sec-Fetch-Site: same-origin", () => {
    expect(
      evaluateCsrfPolicy({
        path: "/api/console/safety/ban",
        method: "POST",
        hasDeviceCookie: false,
        authCookieValues: { "__Secure-dn-console.session_token": "tok_admin" },
        expectedOrigin: "https://console.dropnote.ch",
      }),
    ).toEqual({
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    });

    expect(
      evaluateCsrfPolicy({
        path: "/api/console-auth/email-otp/send-verification-otp",
        method: "POST",
        hasDeviceCookie: false,
        authCookieValues: {},
        expectedOrigin: "https://console.dropnote.ch",
      }),
    ).toEqual({
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    });
  });

  it("does not allow Bearer or X-Device-Session to bypass CSRF on Admin Console paths", () => {
    expect(
      evaluateCsrfPolicy({
        path: "/api/console/email/send",
        method: "POST",
        authorizationHeader: "Bearer forged_token",
        deviceSessionHeader: "dev_tok",
        hasDeviceCookie: false,
        authCookieValues: { "__Secure-dn-console.session_token": "tok_admin" },
        originHeader: "https://evil.example",
        expectedOrigin: "https://console.dropnote.ch",
      }),
    ).toEqual({
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    });
  });

  it("allows Admin Console mutations with Sec-Fetch-Site: same-origin or matching Origin", () => {
    expect(
      evaluateCsrfPolicy({
        path: "/api/console/overview",
        method: "POST",
        hasDeviceCookie: false,
        authCookieValues: { "__Secure-dn-console.session_token": "tok_admin" },
        secFetchSite: "same-origin",
        expectedOrigin: "https://console.dropnote.ch",
      }),
    ).toEqual({ allowed: true });

    expect(
      evaluateCsrfPolicy({
        path: "/api/console/overview",
        method: "POST",
        hasDeviceCookie: false,
        authCookieValues: { "__Secure-dn-console.session_token": "tok_admin" },
        originHeader: "https://console.dropnote.ch",
        expectedOrigin: "https://console.dropnote.ch",
      }),
    ).toEqual({ allowed: true });
  });
});
