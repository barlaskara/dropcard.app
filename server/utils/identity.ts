import type { H3Event } from "h3";
import { getCookie, getHeader, getRequestProtocol, setCookie } from "h3";
import { getOptionalSupabaseAuth } from "./auth";
import {
  DEVICE_COOKIE,
  DEVICE_SESSION_MAX_AGE,
  mintDeviceSession,
  verifyDeviceSession,
} from "./device-session";
import { supabaseAdmin } from "./supabase";

export type Identity = {
  deviceId: string | null;
  userId: string | null;
  anonToken: string | null;
  requiresRotation: boolean;
  deviceMismatch: boolean;
};

async function setEmailDeviceCookie(event: H3Event, deviceId: string): Promise<void> {
  const isHttps =
    getRequestProtocol(event, { xForwardedProto: true }) === "https" ||
    process.env.NODE_ENV === "production";
  setCookie(event, DEVICE_COOKIE, await mintDeviceSession(deviceId), {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
    maxAge: DEVICE_SESSION_MAX_AGE,
  });
}

/**
 * Resolves or provisions a server-managed device record for an already-verified
 * email user (used on older browsers that cannot hold anonymous WebCrypto keys).
 */
export async function ensureEmailDeviceForUser(
  event: H3Event,
  userId: string,
): Promise<{ deviceId: string; anonToken: string }> {
  const cookieDeviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
  if (cookieDeviceId) {
    const { data: existingCookieDev } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token, revoked_at")
      .eq("id", cookieDeviceId)
      .maybeSingle();
    if (existingCookieDev && !existingCookieDev.revoked_at && existingCookieDev.user_id === userId) {
      const token =
        existingCookieDev.legacy_anon_token || `${crypto.randomUUID()}.${crypto.randomUUID()}`;
      if (!existingCookieDev.legacy_anon_token) {
        await supabaseAdmin
          .from("devices")
          .update({ legacy_anon_token: token, last_seen_at: new Date().toISOString() })
          .eq("id", existingCookieDev.id);
      } else {
        void supabaseAdmin
          .from("devices")
          .update({ last_seen_at: new Date().toISOString() })
          .eq("id", existingCookieDev.id)
          .then(
            () => {},
            () => {},
          );
      }
      await setEmailDeviceCookie(event, existingCookieDev.id);
      return { deviceId: existingCookieDev.id, anonToken: token };
    }
  }

  const { data: existingEmailDev } = await supabaseAdmin
    .from("devices")
    .select("id, legacy_anon_token")
    .eq("user_id", userId)
    .eq("platform", "web-email-only")
    .is("revoked_at", null)
    .order("last_seen_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (existingEmailDev) {
    const token =
      existingEmailDev.legacy_anon_token || `${crypto.randomUUID()}.${crypto.randomUUID()}`;
    await supabaseAdmin
      .from("devices")
      .update({
        legacy_anon_token: token,
        last_seen_at: new Date().toISOString(),
      })
      .eq("id", existingEmailDev.id);
    await setEmailDeviceCookie(event, existingEmailDev.id);
    return { deviceId: existingEmailDev.id, anonToken: token };
  }

  const anonToken = `${crypto.randomUUID()}.${crypto.randomUUID()}`;
  const { data: created, error } = await supabaseAdmin
    .from("devices")
    .insert({
      user_id: userId,
      platform: "web-email-only",
      public_key_jwk: {
        kty: "email-auth",
        crv: "none",
        x: "server-managed",
        y: "server-managed",
      } as never,
      legacy_anon_token: anonToken,
      last_seen_at: new Date().toISOString(),
    })
    .select("id, legacy_anon_token")
    .single();

  if (error || !created) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not initialize your email device session.",
    });
  }

  await setEmailDeviceCookie(event, created.id);
  return { deviceId: created.id, anonToken: created.legacy_anon_token ?? anonToken };
}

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
    if (userId) {
      const { data: userDevice } = await supabaseAdmin
        .from("devices")
        .select("id, legacy_anon_token")
        .eq("user_id", userId)
        .is("revoked_at", null)
        .order("last_seen_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (userDevice) {
        return {
          deviceId: userDevice.id,
          userId,
          anonToken: userDevice.legacy_anon_token ?? legacyAnonToken ?? null,
          requiresRotation: false,
          deviceMismatch: false,
        };
      }
    }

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
  if ((!identity.anonToken || !identity.deviceId) && identity.userId) {
    const emailDevice = await ensureEmailDeviceForUser(event, identity.userId);
    return {
      deviceId: emailDevice.deviceId,
      userId: identity.userId,
      anonToken: identity.anonToken ?? emailDevice.anonToken,
      requiresRotation: false,
      deviceMismatch: false,
    };
  }
  if (!identity.anonToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "Email sign-in is required on this browser, or reload to initialize your device.",
    });
  }
  return { ...identity, anonToken: identity.anonToken };
}
