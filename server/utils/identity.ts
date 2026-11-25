import type { H3Event } from "h3";
import { getCookie, getHeader } from "h3";
import { getOptionalSupabaseAuth } from "./auth";
import { DEVICE_COOKIE, verifyDeviceSession } from "./device-session";
import { supabaseAdmin } from "./supabase";

export type Identity = {
  deviceId: string | null;
  userId: string | null;
  anonToken: string | null;
  requiresRotation: boolean;
  deviceMismatch: boolean;
};

export async function resolveIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity> {
  const authHeader = getHeader(event, "authorization");
  const hasAuthHeader = Boolean(authHeader && authHeader.startsWith("Bearer "));

  const [cookieDeviceId, auth] = await Promise.all([
    verifyDeviceSession(getCookie(event, DEVICE_COOKIE)),
    getOptionalSupabaseAuth(event),
  ]);

  const userId = auth?.userId ?? null;

  if (!cookieDeviceId) {
    return {
      deviceId: null,
      userId,
      anonToken: legacyAnonToken ?? null,
      requiresRotation: false,
      deviceMismatch: false,
    };
  }

  const { data: device } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, legacy_anon_token, revoked_at")
    .eq("id", cookieDeviceId)
    .maybeSingle();

  if (!device || device.revoked_at) {
    return {
      deviceId: null,
      userId,
      anonToken: userId ? null : (legacyAnonToken ?? null),
      requiresRotation: Boolean(device?.revoked_at),
      deviceMismatch: false,
    };
  }

  // Strict ownership boundary: never let a signed-out caller or a different user
  // access an email-owned device record or its legacy anonymous token.
  if (device.user_id != null && device.user_id !== userId) {
    const definiteSwitchOrSignedOut = userId !== null || !hasAuthHeader;
    return {
      deviceId: null,
      userId,
      anonToken: null,
      requiresRotation: definiteSwitchOrSignedOut,
      deviceMismatch: true,
    };
  }

  void supabaseAdmin
    .from("devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id)
    .then(
      () => {},
      () => {},
    );

  return {
    deviceId: device.id,
    userId,
    anonToken: device.legacy_anon_token ?? legacyAnonToken ?? null,
    requiresRotation: false,
    deviceMismatch: false,
  };
}

export async function requireIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity & { anonToken: string }> {
  const identity = await resolveIdentity(event, legacyAnonToken);
  if (identity.requiresRotation) {
    throw createError({
      statusCode: 409,
      statusMessage: "Your device session needs to refresh. Reload or sign in again.",
      data: { requiresRotation: true },
    });
  }
  if (!identity.anonToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "This device isn't set up yet. Reload the page and try again.",
    });
  }
  return { ...identity, anonToken: identity.anonToken };
}
