import process from "node:process";
import {
  createError,
  defineEventHandler,
  getCookie,
  getHeader,
  getRequestHost,
  getRequestProtocol,
} from "h3";
import { DEVICE_SESSION_HEADER, extractBearerToken } from "@dropnote/backend";
import { AUTH_SESSION_COOKIE_NAMES, evaluateCsrfPolicy } from "../utils/csrf";
import { DEVICE_COOKIE } from "../utils/device-session";
import { resolveDropNoteRuntimeEnv } from "../utils/runtime-env";

/**
 * Enforces same-origin verification on cookie-authenticated state-changing API requests.
 * Requests authenticating purely via Bearer or X-Device-Session headers (native clients)
 * or carrying no session cookie are exempt.
 */
export default defineEventHandler((event) => {
  const bearerToken = extractBearerToken(getHeader(event, "authorization"));
  const authCookieValues: Record<string, string | undefined> = {};
  for (const name of AUTH_SESSION_COOKIE_NAMES) {
    authCookieValues[name] = getCookie(event, name);
  }

  const { trustProxy } = resolveDropNoteRuntimeEnv(process.env);
  const proto = getRequestProtocol(event, { xForwardedProto: trustProxy });
  const host = getRequestHost(event, { xForwardedHost: trustProxy });
  const expectedOrigin = host ? `${proto}://${host}` : null;

  const result = evaluateCsrfPolicy({
    path: event.path,
    method: event.method,
    authorizationHeader: bearerToken ? `Bearer ${bearerToken}` : null,
    deviceSessionHeader: getHeader(event, DEVICE_SESSION_HEADER),
    hasDeviceCookie: Boolean(getCookie(event, DEVICE_COOKIE)),
    authCookieValues,
    secFetchSite: getHeader(event, "sec-fetch-site"),
    originHeader: getHeader(event, "origin"),
    refererHeader: getHeader(event, "referer"),
    expectedOrigin,
  });

  if (!result.allowed) {
    throw createError({
      statusCode: 403,
      statusMessage: result.message,
      data: { code: result.code },
    });
  }
});
