import { deleteCookie } from "h3";
import { z } from "zod";
import {
  migrateDevicesIntoTarget,
  reconcileContactQrsForUser,
} from "../../utils/device-consolidation";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { isSafePostgrestValue } from "../../utils/server-utils";

const MAX_ACTIVE_DEVICES_PER_USER = 5;
const STALE_DEVICE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

const schema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const userId = auth.userId;
  const identity = await resolveIdentity(event, data.anonToken);

  if (identity.deviceMismatch || identity.requiresRotation) {
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
    throw createError({
      statusCode: 409,
      statusMessage: "This browser device belongs to another session. Refreshing device identity…",
      data: { requiresRotation: true },
    });
  }

  const deviceId = identity.deviceId;
  const anonToken = identity.anonToken;

  if (!deviceId) {
    throw createError({
      statusCode: 409,
      statusMessage: "Device session isn't ready yet. Refreshing device identity…",
      data: { requiresRotation: true },
    });
  }

  // Verify the current device is unbound or already owned by this exact userId
  const { data: currentDevice } = await supabaseAdmin
    .from("devices")
    .select("id, user_id")
    .eq("id", deviceId)
    .maybeSingle();

  if (!currentDevice) {
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
    throw createError({
      statusCode: 409,
      statusMessage: "Device session expired. Refreshing device identity…",
      data: { requiresRotation: true },
    });
  }

  if (currentDevice.user_id != null && currentDevice.user_id !== userId) {
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
    throw createError({
      statusCode: 409,
      statusMessage: "This browser device belongs to another account.",
      data: { requiresRotation: true },
    });
  }

  const nowIso = new Date().toISOString();

  // 1. Link this anonymous device to the signed-in user (never steal another user's device)
  await supabaseAdmin
    .from("devices")
    .update({ user_id: userId, last_seen_at: nowIso })
    .eq("id", deviceId);

  // 2. Bind unclaimed anonymous chats (by verified anon token OR device ID) to this account
  const aFilters: string[] = [];
  const bFilters: string[] = [];
  if (isSafePostgrestValue(anonToken)) {
    aFilters.push(`anon_token_a.eq.${anonToken}`);
    bFilters.push(`anon_token_b.eq.${anonToken}`);
  }
  if (isSafePostgrestValue(deviceId)) {
    aFilters.push(`device_a.eq.${deviceId}`);
    bFilters.push(`device_b.eq.${deviceId}`);
  }

  if (aFilters.length) {
    const { data: chatsA } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id, participant_b_id, bound_at")
      .or(aFilters.join(","))
      .is("participant_a_id", null);
    for (const c of chatsA ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_a_id: userId,
          device_a: deviceId,
          bound_at: c.participant_b_id != null ? nowIso : c.bound_at,
        })
        .eq("id", c.id)
        .is("participant_a_id", null);
    }
  }

  if (bFilters.length) {
    const { data: chatsB } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id, participant_b_id")
      .or(bFilters.join(","))
      .is("participant_b_id", null);
    for (const c of chatsB ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_b_id: userId,
          device_b: deviceId,
          bound_at: c.participant_a_id != null ? nowIso : null,
        })
        .eq("id", c.id)
        .is("participant_b_id", null);
    }
  }

  // 3. Bind unclaimed Notes, Contact QRs, Requests, Spaces, Check-ins & Push on this device
  if (anonToken) {
    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId, owner_device_id: deviceId })
      .eq("owner_anon_token", anonToken)
      .eq("kind", "note")
      .is("owner_id", null);
    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("owner_anon_token", anonToken)
      .is("owner_id", null);
  }
  await supabaseAdmin
    .from("qr_codes")
    .update({ owner_id: userId })
    .eq("owner_device_id", deviceId)
    .is("owner_id", null);

  await supabaseAdmin
    .from("contact_requests")
    .update({ from_user: userId })
    .eq("from_device", deviceId)
    .is("from_user", null);
  await supabaseAdmin
    .from("contact_requests")
    .update({ to_user: userId })
    .eq("to_device", deviceId)
    .is("to_user", null);

  await supabaseAdmin
    .from("spaces")
    .update({ host_id: userId })
    .eq("host_device_id", deviceId)
    .is("host_id", null);

  await supabaseAdmin
    .from("pool_checkins")
    .update({ user_id: userId })
    .eq("device_id", deviceId)
    .is("user_id", null);

  await supabaseAdmin
    .from("push_subscriptions")
    .update({ user_id: userId })
    .eq("device_id", deviceId)
    .is("user_id", null);

  // 4. Keep concurrent active devices (up to 5 seen within 30 days) while migrating &
  //    pruning older/excess devices safely without losing Notes, chats, requests, or Hi/DM quotas.
  const { data: userDevices } = await supabaseAdmin
    .from("devices")
    .select("id, last_seen_at")
    .eq("user_id", userId)
    .order("last_seen_at", { ascending: false });

  const allUserDeviceIds = (userDevices ?? []).map((d) => d.id);
  const cutoffMs = Date.now() - STALE_DEVICE_AGE_MS;

  const activeKeptIds = new Set<string>([deviceId]);
  const staleOrExcessIds: string[] = [];

  for (const dev of userDevices ?? []) {
    if (dev.id === deviceId) continue;
    const seenMs = Date.parse(dev.last_seen_at ?? "");
    const isStale = Number.isFinite(seenMs) ? seenMs < cutoffMs : false;
    if (!isStale && activeKeptIds.size < MAX_ACTIVE_DEVICES_PER_USER) {
      activeKeptIds.add(dev.id);
    } else {
      staleOrExcessIds.push(dev.id);
    }
  }

  let prunedDevices = 0;
  if (staleOrExcessIds.length > 0) {
    prunedDevices = await migrateDevicesIntoTarget({
      userId,
      targetDeviceId: deviceId,
      sourceDeviceIds: staleOrExcessIds,
    });
  } else {
    // Still reconcile Contact QRs across active concurrent devices so the user has 1 canonical code
    await reconcileContactQrsForUser({
      userId,
      targetDeviceId: deviceId,
      deviceIds: allUserDeviceIds.length > 0 ? allUserDeviceIds : [deviceId],
    });
  }

  return { ok: true as const, deviceId, prunedDevices };
});
