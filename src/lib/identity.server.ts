/**
 * Single source of truth for "who is making this request".
 *
 *   Layer 3  account  (supabase user_id, optional)
 *   Layer 2  device   (device row + httpOnly session cookie)
 *   Layer 1  keypair  (non-extractable ECDSA key in the browser)
 *
 * Server-only. Every server function should call resolveIdentity() instead
 * of trusting a client-supplied anon token.
 */
import { getCookie } from "@tanstack/react-start/server";
import { DEVICE_COOKIE, verifyDeviceSession } from "./device-session.server";

export type Identity = {
  /** Verified device id, or null when the caller has no device session yet. */
  deviceId: string | null;
  /** Account id when the device has been adopted by an account. */
  userId: string | null;
  /**
   * Stable per-device ownership token used by the existing data model.
   * Derived server-side from the device row; falls back to the legacy
   * client-supplied token during the migration window.
   */
  anonToken: string | null;
};

export async function resolveIdentity(legacyAnonToken?: string | null): Promise<Identity> {
  const deviceId = await verifyDeviceSession(getCookie(DEVICE_COOKIE));

  if (!deviceId) {
    return { deviceId: null, userId: null, anonToken: legacyAnonToken ?? null };
  }

  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data: device } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, legacy_anon_token, revoked_at")
    .eq("id", deviceId)
    .maybeSingle();

  if (!device || device.revoked_at) {
    return { deviceId: null, userId: null, anonToken: legacyAnonToken ?? null };
  }

  // Best-effort liveness ping; never block the request on it.
  void supabaseAdmin
    .from("devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id);

  return {
    deviceId: device.id,
    userId: device.user_id,
    anonToken: device.legacy_anon_token ?? legacyAnonToken ?? null,
  };
}

/** Identity or throw — for actions that must know the caller. */
export async function requireIdentity(
  legacyAnonToken?: string | null,
): Promise<Identity & { anonToken: string }> {
  const identity = await resolveIdentity(legacyAnonToken);
  if (!identity.anonToken) {
    throw new Error("This device isn't set up yet. Reload the page and try again.");
  }
  return { ...identity, anonToken: identity.anonToken };
}

