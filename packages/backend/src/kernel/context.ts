export const DEVICE_COOKIE_NAME = "mb_device";
export const DEVICE_SESSION_HEADER = "x-device-session";

export interface ActorIdentity {
  deviceId: string | null;
  userId: string | null;
  anonToken: string | null;
  requiresRotation: boolean;
  deviceMismatch: boolean;
}

/**
 * Resolves the raw device session token using dual transport:
 * mobile clients send `X-Device-Session`, while web clients use the `mb_device` HttpOnly cookie.
 */
export function extractDeviceSessionToken(input: {
  cookieToken?: string | null;
  headerToken?: string | null;
}): string | null {
  const fromHeader = input.headerToken?.trim();
  if (fromHeader) return fromHeader;
  const fromCookie = input.cookieToken?.trim();
  if (fromCookie) return fromCookie;
  return null;
}

export function extractBearerToken(authorizationHeader?: string | null): string | null {
  if (!authorizationHeader) return null;
  if (!authorizationHeader.startsWith("Bearer ")) return null;
  const token = authorizationHeader.slice("Bearer ".length).trim();
  return token || null;
}
