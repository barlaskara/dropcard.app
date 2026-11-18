import { setCookie } from "h3";
import { z } from "zod";

const schema = z.object({
  deviceId: z.string().uuid(),
  nonce: z.string().min(16).max(128),
  signature: z.string().min(16).max(512),
});

export default defineEventHandler(async (event) => {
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

  await supabaseAdmin
    .from("device_challenges")
    .update({ used_at: new Date().toISOString() })
    .eq("nonce", data.nonce);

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

  setCookie(event, DEVICE_COOKIE, await mintDeviceSession(device.id), {
    httpOnly: true,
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
