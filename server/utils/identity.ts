import type { H3Event } from "h3";
import { getCookie, getHeader } from "h3";
import {
  DEVICE_SESSION_HEADER,
  extractBearerToken,
  extractDeviceSessionToken,
  type ActorIdentity,
} from "@dropnote/backend";
import { getOptionalSupabaseAuth } from "./auth";
import { getBackendServices, handleDomainError } from "./container";
import { DEVICE_COOKIE } from "./device-session";

export type Identity = ActorIdentity;

export async function resolveIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity> {
  const authHeader = getHeader(event, "authorization");
  const hasAuthHeader = Boolean(extractBearerToken(authHeader));
  const sessionToken = extractDeviceSessionToken({
    cookieToken: getCookie(event, DEVICE_COOKIE),
    headerToken: getHeader(event, DEVICE_SESSION_HEADER),
  });

  const auth = await getOptionalSupabaseAuth(event);

  return await getBackendServices().identity.resolve({
    sessionToken,
    authUserId: auth?.userId ?? null,
    hasAuthHeader,
    legacyAnonToken,
  });
}

export async function requireIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity & { anonToken: string }> {
  const authHeader = getHeader(event, "authorization");
  const hasAuthHeader = Boolean(extractBearerToken(authHeader));
  const sessionToken = extractDeviceSessionToken({
    cookieToken: getCookie(event, DEVICE_COOKIE),
    headerToken: getHeader(event, DEVICE_SESSION_HEADER),
  });

  const auth = await getOptionalSupabaseAuth(event);

  try {
    return await getBackendServices().identity.require({
      sessionToken,
      authUserId: auth?.userId ?? null,
      hasAuthHeader,
      legacyAnonToken,
    });
  } catch (err) {
    handleDomainError(err, event);
  }
}
