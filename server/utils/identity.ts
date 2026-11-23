import type { H3Event } from "h3";
import { getCookie } from "h3";
import { getOptionalSupabaseAuth } from "./auth";
import { DEVICE_COOKIE, verifyDeviceSession } from "./device-session";
import { supabaseAdmin } from "./supabase";

export type Identity = {
  deviceId: string | null;
  userId: string | null;
  anonToken: string | null;
};

export async function resolveIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity> {
  const [deviceId, auth] = await Promise.all([
    verifyDeviceSession(getCookie(event, DEVICE_COOKIE)),
    getOptionalSupabaseAuth(event),
  ]);

  const userId = auth?.userId ?? null;

  if (!deviceId) {
    return { deviceId: null, userId, anonToken: legacyAnonToken ?? null };
  }

  const { data: device } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, legacy_anon_token, revoked_at")
    .eq("id", deviceId)
    .maybeSingle();

  if (!device || device.revoked_at) {
    return { deviceId: null, userId, anonToken: legacyAnonToken ?? null };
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
  };
}

export async function requireIdentity(
  event: H3Event,
  legacyAnonToken?: string | null,
): Promise<Identity & { anonToken: string }> {
  const identity = await resolveIdentity(event, legacyAnonToken);
  if (!identity.anonToken) {
    throw createError({
      statusCode: 400,
      statusMessage: "This device isn't set up yet. Reload the page and try again.",
    });
  }
  return { ...identity, anonToken: identity.anonToken };
}
