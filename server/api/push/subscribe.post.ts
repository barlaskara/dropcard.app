import { getCookie } from "h3";
import { pushSubscribeInputSchema } from "@dropnote/contracts";
import { getDbPool } from "../../utils/db";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "push:subscribe", 30, 60_000);
  const data = await readValidatedBodySafe(event, pushSubscribeInputSchema);
  const pool = getDbPool();

  if (data.backgroundRotation === true) {
    const cookieDeviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
    if (!cookieDeviceId) {
      throw createError({ statusCode: 401, statusMessage: "Device session required." });
    }

    const devRes = await pool.query(
      `SELECT id, user_id, revoked_at FROM public.devices WHERE id = $1::uuid LIMIT 1`,
      [cookieDeviceId],
    );
    const device = devRes.rows[0] as
      | { id: string; user_id: string | null; revoked_at: string | Date | null }
      | undefined;

    if (!device || device.revoked_at != null) {
      throw createError({ statusCode: 401, statusMessage: "Device session expired." });
    }

    if (data.oldEndpoint) {
      const oldRes = await pool.query(
        `SELECT id FROM public.push_subscriptions
         WHERE device_id = $1::uuid AND endpoint = $2
         LIMIT 1`,
        [device.id, data.oldEndpoint],
      );
      if (oldRes.rows.length === 0) {
        throw createError({
          statusCode: 401,
          statusMessage: "Push subscription ownership could not be verified.",
        });
      }
    } else if (device.user_id != null) {
      const anyRes = await pool.query(
        `SELECT id FROM public.push_subscriptions WHERE device_id = $1::uuid LIMIT 1`,
        [device.id],
      );
      if (anyRes.rows.length === 0) {
        throw createError({
          statusCode: 401,
          statusMessage: "Push subscription ownership could not be verified.",
        });
      }
    }

    if (data.oldEndpoint && data.oldEndpoint !== data.endpoint) {
      await pool.query(
        `DELETE FROM public.push_subscriptions WHERE device_id = $1::uuid AND endpoint = $2`,
        [device.id, data.oldEndpoint],
      );
    }

    try {
      await pool.query(
        `INSERT INTO public.push_subscriptions (endpoint, p256dh, auth, device_id, user_id)
         VALUES ($1, $2, $3, $4::uuid, $5::uuid)
         ON CONFLICT (endpoint) DO UPDATE SET
           p256dh = EXCLUDED.p256dh,
           auth = EXCLUDED.auth,
           device_id = EXCLUDED.device_id,
           user_id = EXCLUDED.user_id`,
        [data.endpoint, data.p256dh, data.auth, device.id, device.user_id ?? null],
      );
    } catch {
      throw createError({ statusCode: 500, statusMessage: "Could not save push subscription." });
    }
    return { ok: true as const };
  }

  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId && !identity.userId) {
    throw createError({ statusCode: 403, statusMessage: "Device identity required." });
  }

  try {
    await pool.query(
      `INSERT INTO public.push_subscriptions (endpoint, p256dh, auth, device_id, user_id)
       VALUES ($1, $2, $3, $4::uuid, $5::uuid)
       ON CONFLICT (endpoint) DO UPDATE SET
         p256dh = EXCLUDED.p256dh,
         auth = EXCLUDED.auth,
         device_id = EXCLUDED.device_id,
         user_id = EXCLUDED.user_id`,
      [data.endpoint, data.p256dh, data.auth, identity.deviceId ?? null, identity.userId ?? null],
    );
  } catch {
    throw createError({ statusCode: 500, statusMessage: "Could not save push subscription." });
  }
  return { ok: true as const };
});
