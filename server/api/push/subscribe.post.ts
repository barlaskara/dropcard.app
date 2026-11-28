import { getCookie } from "h3";
import { pushSubscribeInputSchema } from "@dropnote/contracts";

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "push:subscribe", 30, 60_000);
  const data = await readValidatedBodySafe(event, pushSubscribeInputSchema);

  if (data.backgroundRotation === true) {
    const cookieDeviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
    if (!cookieDeviceId) {
      throw createError({ statusCode: 401, statusMessage: "Device session required." });
    }

    const { data: device, error: devErr } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, revoked_at")
      .eq("id", cookieDeviceId)
      .maybeSingle();

    if (devErr || !device || device.revoked_at != null) {
      throw createError({ statusCode: 401, statusMessage: "Device session expired." });
    }

    if (data.oldEndpoint) {
      const { data: oldRow } = await supabaseAdmin
        .from("push_subscriptions")
        .select("id")
        .eq("device_id", device.id)
        .eq("endpoint", data.oldEndpoint)
        .maybeSingle();
      if (!oldRow) {
        throw createError({
          statusCode: 401,
          statusMessage: "Push subscription ownership could not be verified.",
        });
      }
    } else if (device.user_id != null) {
      const { data: anyOwned } = await supabaseAdmin
        .from("push_subscriptions")
        .select("id")
        .eq("device_id", device.id)
        .limit(1)
        .maybeSingle();
      if (!anyOwned) {
        throw createError({
          statusCode: 401,
          statusMessage: "Push subscription ownership could not be verified.",
        });
      }
    }

    if (data.oldEndpoint && data.oldEndpoint !== data.endpoint) {
      await supabaseAdmin
        .from("push_subscriptions")
        .delete()
        .eq("device_id", device.id)
        .eq("endpoint", data.oldEndpoint);
    }

    const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
      {
        endpoint: data.endpoint,
        p256dh: data.p256dh,
        auth: data.auth,
        device_id: device.id,
        user_id: device.user_id ?? null,
      },
      { onConflict: "endpoint" },
    );

    if (error) {
      throw createError({ statusCode: 500, statusMessage: "Could not save push subscription." });
    }
    return { ok: true as const };
  }

  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId && !identity.userId) {
    throw createError({ statusCode: 403, statusMessage: "Device identity required." });
  }

  const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
    {
      endpoint: data.endpoint,
      p256dh: data.p256dh,
      auth: data.auth,
      device_id: identity.deviceId ?? null,
      user_id: identity.userId ?? null,
    },
    { onConflict: "endpoint" },
  );

  if (error) {
    throw createError({ statusCode: 500, statusMessage: "Could not save push subscription." });
  }
  return { ok: true as const };
});
