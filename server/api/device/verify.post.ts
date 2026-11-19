import { getRequestProtocol, setCookie } from "h3";
import { z } from "zod";

const schema = z.object({
  deviceId: z.string().uuid(),
  nonce: z.string().min(16).max(128),
  signature: z.string().min(16).max(512),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "device:verify", 20, 60_000);
  const data = await readValidatedBodySafe(event, schema);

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
    throw createError({ statusCode: 400, statusMessage: "Challenge expired. Try again." });
  }

  // Atomically mark nonce as consumed to prevent concurrent replay races
  const { data: consumed } = await supabaseAdmin
    .from("device_challenges")
    .update({ used_at: new Date().toISOString() })
    .eq("nonce", data.nonce)
    .is("used_at", null)
    .select("nonce")
    .maybeSingle();
  if (!consumed) {
    throw createError({ statusCode: 400, statusMessage: "Challenge already used. Try again." });
  }

  const { data: device } = await supabaseAdmin
    .from("devices")
    .select("id, public_key_jwk, user_id, revoked_at")
    .eq("id", data.deviceId)
    .maybeSingle();
  if (!device || device.revoked_at) {
    throw createError({ statusCode: 403, statusMessage: "This device is no longer trusted." });
  }

  const ok = await verifyDeviceSignature(
    device.public_key_jwk as JsonWebKey,
    `${data.deviceId}.${data.nonce}`,
    data.signature,
  );
  if (!ok) throw createError({ statusCode: 403, statusMessage: "Device signature rejected." });

  const isHttps =
    getRequestProtocol(event, { xForwardedProto: true }) === "https" ||
    process.env.NODE_ENV === "production";

  setCookie(event, DEVICE_COOKIE, await mintDeviceSession(device.id), {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    path: "/",
    maxAge: DEVICE_SESSION_MAX_AGE,
  });

  await supabaseAdmin
    .from("devices")
    .update({ last_seen_at: new Date().toISOString() })
    .eq("id", device.id);

  return { deviceId: device.id, userId: device.user_id };
});
