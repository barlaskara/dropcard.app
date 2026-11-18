import { createServerFn } from "@tanstack/react-start";
import { getCookie, setCookie } from "@tanstack/react-start/server";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const jwkSchema = z
  .object({
    kty: z.string(),
    crv: z.string(),
    x: z.string(),
    y: z.string(),
  })
  .passthrough();

// ============================================================================
// WHO AM I — cheap identity probe used on every app boot
// ============================================================================
export const getDeviceIdentity = createServerFn({ method: "POST" }).handler(async () => {
  const { resolveIdentity } = await import("./identity.server");
  const identity = await resolveIdentity();
  return { deviceId: identity.deviceId, userId: identity.userId, hasSession: !!identity.deviceId };
});

// ============================================================================
// REGISTER — first launch on a device. Returns a challenge to sign.
// ============================================================================
export const registerDevice = createServerFn({ method: "POST" })
  .inputValidator(
    (d: { publicKeyJwk: unknown; platform?: string; legacyAnonToken?: string }) =>
      z
        .object({
          publicKeyJwk: jwkSchema,
          platform: z.string().max(64).optional(),
          legacyAnonToken: z.string().min(16).max(128).optional(),
        })
        .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    // Reuse the token this browser already had so existing notes/chats
    // stay attached to the same identity after the upgrade.
    const anonToken =
      data.legacyAnonToken ?? `${crypto.randomUUID()}.${crypto.randomUUID()}`;

    const { data: device, error } = await supabaseAdmin
      .from("devices")
      .insert({
        public_key_jwk: data.publicKeyJwk as never,
        platform: data.platform ?? null,
        legacy_anon_token: anonToken,
      })
      .select("id")
      .single();
    if (error || !device) throw new Error(error?.message ?? "Could not register this device.");

    const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });

    return { deviceId: device.id, nonce };
  });

// ============================================================================
// CHALLENGE — returning device asks for a fresh nonce to prove its key
// ============================================================================
export const requestDeviceChallenge = createServerFn({ method: "POST" })
  .inputValidator((d: { deviceId: string }) => z.object({ deviceId: z.string().uuid() }).parse(d))
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const { data: device } = await supabaseAdmin
      .from("devices")
      .select("id, revoked_at")
      .eq("id", data.deviceId)
      .maybeSingle();
    if (!device || device.revoked_at) return { nonce: null as string | null, unknown: true };

    await supabaseAdmin
      .from("device_challenges")
      .delete()
      .eq("device_id", device.id)
      .lt("expires_at", new Date().toISOString());

    const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
    await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });
    return { nonce, unknown: false };
  });

// ============================================================================
// VERIFY — check the signature, mint the httpOnly device session cookie
// ============================================================================
export const verifyDeviceChallenge = createServerFn({ method: "POST" })
  .inputValidator((d: { deviceId: string; nonce: string; signature: string }) =>
    z
      .object({
        deviceId: z.string().uuid(),
        nonce: z.string().min(16).max(128),
        signature: z.string().min(16).max(512),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { mintDeviceSession, verifyDeviceSignature, DEVICE_COOKIE, DEVICE_SESSION_MAX_AGE } =
      await import("./device-session.server");

    const { data: challenge } = await supabaseAdmin
      .from("device_challenges")
      .select("nonce, device_id, expires_at, used_at")
      .eq("nonce", data.nonce)
      .maybeSingle();

    if (
      !challenge ||
      challenge.used_at ||
      challenge.device_id !== data.deviceId ||
      new Date(challenge.expires_at).getTime() < Date.now()
    ) {
      if (challenge && new Date(challenge.expires_at).getTime() < Date.now()) {
        await supabaseAdmin.from("device_challenges").delete().eq("nonce", data.nonce);
      }
      throw new Error("Challenge expired. Try again.");
    }

    // Single use, no matter the outcome.
    await supabaseAdmin
      .from("device_challenges")
      .update({ used_at: new Date().toISOString() })
      .eq("nonce", data.nonce);

    const { data: device } = await supabaseAdmin
      .from("devices")
      .select("id, public_key_jwk, user_id, revoked_at")
      .eq("id", data.deviceId)
      .maybeSingle();
    if (!device || device.revoked_at) throw new Error("This device is no longer trusted.");

    const ok = await verifyDeviceSignature(
      device.public_key_jwk as JsonWebKey,
      `${data.deviceId}.${data.nonce}`,
      data.signature,
    );
    if (!ok) throw new Error("Device signature rejected.");

    setCookie(DEVICE_COOKIE, await mintDeviceSession(device.id), {
      httpOnly: true,
      // The app can run inside a cross-site iframe (preview/embeds), where a
      // "lax" cookie is dropped and the device session never sticks.
      sameSite: "none",
      secure: true,
      path: "/",
      maxAge: DEVICE_SESSION_MAX_AGE,
    });

    await supabaseAdmin
      .from("devices")
      .update({ last_seen_at: new Date().toISOString() })
      .eq("id", device.id);

    return { deviceId: device.id, userId: device.user_id };
  });

// ============================================================================
// ADOPT — an account takes ownership of the current device (and its history)
// ============================================================================
export const adoptCurrentDevice = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { label?: string }) => z.object({ label: z.string().max(64).optional() }).parse(d))
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { DEVICE_COOKIE, verifyDeviceSession } = await import("./device-session.server");

    const deviceId = await verifyDeviceSession(getCookie(DEVICE_COOKIE));
    if (!deviceId) return { adopted: false as const };

    await supabaseAdmin
      .from("devices")
      .update({ user_id: context.userId, label: data.label ?? null })
      .eq("id", deviceId);

    return { adopted: true as const, deviceId };
  });
