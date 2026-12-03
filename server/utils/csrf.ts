export const AUTH_SESSION_COOKIE_NAMES = [
  "better-auth.session_token",
  "__Secure-better-auth.session_token",
  "dn-host.session_token",
  "__Secure-dn-host.session_token",
  "dn-console.session_token",
  "__Secure-dn-console.session_token",
] as const;

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

export interface CsrfPolicyInput {
  path: string;
  method: string;
  authorizationHeader?: string | null;
  deviceSessionHeader?: string | null;
  hasDeviceCookie: boolean;
  authCookieValues: Record<string, string | undefined>;
  secFetchSite?: string | null;
  originHeader?: string | null;
  refererHeader?: string | null;
  expectedOrigin?: string | null;
}

export type CsrfPolicyResult =
  | { allowed: true }
  | { allowed: false; code: "CSRF_ORIGIN_MISMATCH"; message: string };

/**
 * Evaluates same-origin CSRF rules for cookie-authenticated state-changing `/api/*` requests
 * across consumer (`better-auth`), host (`dn-host`), and admin (`dn-console`) session planes.
 */
export function evaluateCsrfPolicy(input: CsrfPolicyInput): CsrfPolicyResult {
  if (!input.path.startsWith("/api/")) {
    return { allowed: true };
  }
  if (SAFE_METHODS.has(input.method.toUpperCase())) {
    return { allowed: true };
  }

  const hasBearer = Boolean(input.authorizationHeader?.trim().toLowerCase().startsWith("bearer "));
  const hasDeviceHeader = Boolean(input.deviceSessionHeader?.trim());
  if (hasBearer || hasDeviceHeader) {
    return { allowed: true };
  }

  const hasAuthCookie = AUTH_SESSION_COOKIE_NAMES.some((name) =>
    Boolean(input.authCookieValues[name]),
  );
  if (!input.hasDeviceCookie && !hasAuthCookie) {
    return { allowed: true };
  }

  const secFetchSite = input.secFetchSite?.toLowerCase().trim();
  if (secFetchSite === "cross-site") {
    return {
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    };
  }

  const sourceHeader = input.originHeader || input.refererHeader;
  if (!sourceHeader) {
    return { allowed: true };
  }

  let sourceOrigin: string;
  try {
    sourceOrigin = new URL(sourceHeader).origin;
  } catch {
    return {
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    };
  }

  if (!input.expectedOrigin) {
    return { allowed: true };
  }

  if (sourceOrigin !== input.expectedOrigin) {
    return {
      allowed: false,
      code: "CSRF_ORIGIN_MISMATCH",
      message: "Cross-site request blocked.",
    };
  }

  return { allowed: true };
}
