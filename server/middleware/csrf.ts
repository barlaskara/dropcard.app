import {
  createError,
  defineEventHandler,
  getCookie,
  getHeader,
  getRequestHost,
  getRequestProtocol,
} from "h3";
import { DEVICE_SESSION_HEADER, extractBearerToken } from "@dropnote/backend";
import { DEVICE_COOKIE } from "../utils/device-session";

const SAFE_METHODS = new Set(["GET", "HEAD", "OPTIONS"]);

/**
 * Enforces same-origin verification on cookie-authenticated state-changing API requests.
 * Requests authenticating purely via Bearer or X-Device-Session headers (native clients)
 * or carrying no session cookie are exempt.
 */
export default defineEventHandler((event) => {
  if (!event.path.startsWith("/api/")) return;
  if (SAFE_METHODS.has(event.method.toUpperCase())) return;

  const hasBearer = Boolean(extractBearerToken(getHeader(event, "authorization")));
  const hasDeviceHeader = Boolean(getHeader(event, DEVICE_SESSION_HEADER)?.trim());
  if (hasBearer || hasDeviceHeader) return;

  const hasDeviceCookie = Boolean(getCookie(event, DEVICE_COOKIE));
  const hasAuthCookie = Boolean(
    getCookie(event, "better-auth.session_token") ||
      getCookie(event, "__Secure-better-auth.session_token"),
  );
  if (!hasDeviceCookie && !hasAuthCookie) return;

  const secFetchSite = getHeader(event, "sec-fetch-site")?.toLowerCase().trim();
  if (secFetchSite === "cross-site") {
    throw createError({
      statusCode: 403,
      statusMessage: "Cross-site request blocked.",
    });
  }

  const originHeader = getHeader(event, "origin");
  const refererHeader = getHeader(event, "referer");
  const sourceHeader = originHeader || refererHeader;
  if (!sourceHeader) return;

  let sourceOrigin: string;
  try {
    sourceOrigin = new URL(sourceHeader).origin;
  } catch {
    throw createError({
      statusCode: 403,
      statusMessage: "Cross-site request blocked.",
    });
  }

  const proto = getRequestProtocol(event, { xForwardedProto: true });
  const host = getRequestHost(event, { xForwardedHost: true });
  if (!host) return;
  const expectedOrigin = `${proto}://${host}`;
  if (sourceOrigin !== expectedOrigin) {
    throw createError({
      statusCode: 403,
      statusMessage: "Cross-site request blocked.",
    });
  }
});
