import { deleteCookie } from "h3";
import { z } from "zod";
import { cleanupPoolArtifacts } from "../../utils/cleanup";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";
import { broadcastInboxNotification } from "../../utils/realtime";
import { supabaseAdmin } from "../../utils/supabase";

const schema = z.object({
  confirm: z.literal("DELETE", {
    message: "Type DELETE to confirm account deletion.",
  }),
  anonToken: safeAnonTokenSchema.optional(),
});

function hasConfiguredSupabaseAdmin(): boolean {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return Boolean(
    supabaseUrl &&
      !supabaseUrl.includes("placeholder") &&
      serviceRoleKey &&
      !serviceRoleKey.includes("placeholder"),
  );
}

async function collectIds(
  table: "chats" | "qr_codes" | "spaces",
  column: string,
  value: string,
  into: Set<string>,
) {
  const { data } = await supabaseAdmin.from(table).select("id").eq(column, value);
  for (const row of data ?? []) {
    if (typeof row.id === "string" && row.id) into.add(row.id);
  }
}

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "account:delete", 5, 60_000);

  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Type DELETE to confirm account deletion.",
  });

  const userId = auth.userId;
  const identity = await resolveIdentity(event, data.anonToken);

  // 1. Collect all devices and legacy anon tokens owned by this user
  const deviceIds = new Set<string>();
  const anonTokens = new Set<string>();

  const { data: userDevices } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, legacy_anon_token")
    .eq("user_id", userId);

  for (const dev of userDevices ?? []) {
    if (dev.id) deviceIds.add(dev.id);
    if (dev.legacy_anon_token) anonTokens.add(dev.legacy_anon_token);
  }

  // Include active device only if it belongs to this user or is unbound (verified via signed device cookie)
  let verifiedDeviceAnonToken: string | null = null;
  if (identity.deviceId) {
    const { data: activeDev } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .eq("id", identity.deviceId)
      .maybeSingle();
    if (activeDev && (!activeDev.user_id || activeDev.user_id === userId)) {
      deviceIds.add(activeDev.id);
      if (activeDev.legacy_anon_token) {
        anonTokens.add(activeDev.legacy_anon_token);
        verifiedDeviceAnonToken = activeDev.legacy_anon_token;
      }
    }
  }
  // Only fall back to caller-provided anonToken for unbound rows when not conflicting with verified device token
  const fallbackUnboundToken =
    !verifiedDeviceAnonToken && data.anonToken ? data.anonToken : null;

  const ownedDeviceList = Array.from(deviceIds);
  const ownedAnonList = Array.from(anonTokens);

  // 2. Delete hosted spaces (this also checks out members & strips deleted spaces from their presence)
  const hostedSpaceMap = new Map<string, string>();
  const { data: spacesByUser } = await supabaseAdmin
    .from("spaces")
    .select("id, short_id")
    .eq("host_id", userId);
  for (const sp of spacesByUser ?? []) {
    if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
  }
  for (const devId of ownedDeviceList) {
    const { data: spacesByDev } = await supabaseAdmin
      .from("spaces")
      .select("id, short_id")
      .eq("host_device_id", devId);
    for (const sp of spacesByDev ?? []) {
      if (sp.short_id !== "open") hostedSpaceMap.set(sp.id, sp.short_id);
    }
  }
  for (const [spaceId, shortId] of hostedSpaceMap.entries()) {
    await cleanupPoolArtifacts(spaceId, shortId);
  }

  // 3. Remove user's space check-ins and offer redemptions (including visitor_key matches)
  const visitorKeys = [`user:${userId}`, ...ownedDeviceList.map((id) => `device:${id}`)];
  await supabaseAdmin.from("pool_checkins").delete().eq("user_id", userId);
  await supabaseAdmin.from("pool_checkins").delete().in("visitor_key", visitorKeys);
  await supabaseAdmin.from("offer_redemptions").delete().eq("redeemed_by_user", userId);
  if (ownedDeviceList.length > 0) {
    await supabaseAdmin.from("pool_checkins").delete().in("device_id", ownedDeviceList);
    await supabaseAdmin.from("offer_redemptions").delete().in("redeemed_by_device", ownedDeviceList);
  }

  // 4. Collect all QR codes / Notes owned by user or verified devices
  const ownedQrIds = new Set<string>();
  await collectIds("qr_codes", "owner_id", userId, ownedQrIds);
  for (const devId of ownedDeviceList) {
    await collectIds("qr_codes", "owner_device_id", devId, ownedQrIds);
  }
  for (const token of ownedAnonList) {
    const { data: qrRows } = await supabaseAdmin
      .from("qr_codes")
      .select("id, owner_id")
      .eq("owner_anon_token", token);
    for (const row of qrRows ?? []) {
      if (!row.owner_id || row.owner_id === userId) ownedQrIds.add(row.id);
    }
  }
  if (fallbackUnboundToken) {
    const { data: unboundQrRows } = await supabaseAdmin
      .from("qr_codes")
      .select("id")
      .eq("owner_anon_token", fallbackUnboundToken)
      .is("owner_id", null)
      .is("owner_device_id", null);
    for (const row of unboundQrRows ?? []) ownedQrIds.add(row.id);
  }

  // 5. Collect all chats where user, verified devices, or owned QR codes are participants
  const chatIds = new Set<string>();
  await collectIds("chats", "participant_a_id", userId, chatIds);
  await collectIds("chats", "participant_b_id", userId, chatIds);
  for (const devId of ownedDeviceList) {
    await collectIds("chats", "device_a", devId, chatIds);
    await collectIds("chats", "device_b", devId, chatIds);
  }
  for (const token of ownedAnonList) {
    const { data: chatsA } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id")
      .eq("anon_token_a", token);
    for (const c of chatsA ?? []) {
      if (!c.participant_a_id || c.participant_a_id === userId) chatIds.add(c.id);
    }
    const { data: chatsB } = await supabaseAdmin
      .from("chats")
      .select("id, participant_b_id")
      .eq("anon_token_b", token);
    for (const c of chatsB ?? []) {
      if (!c.participant_b_id || c.participant_b_id === userId) chatIds.add(c.id);
    }
  }
  if (fallbackUnboundToken) {
    const { data: unboundA } = await supabaseAdmin
      .from("chats")
      .select("id")
      .eq("anon_token_a", fallbackUnboundToken)
      .is("participant_a_id", null)
      .is("device_a", null);
    for (const c of unboundA ?? []) chatIds.add(c.id);
    const { data: unboundB } = await supabaseAdmin
      .from("chats")
      .select("id")
      .eq("anon_token_b", fallbackUnboundToken)
      .is("participant_b_id", null)
      .is("device_b", null);
    for (const c of unboundB ?? []) chatIds.add(c.id);
  }
  for (const qrId of ownedQrIds) {
    await collectIds("chats", "qr_code_id", qrId, chatIds);
  }

  // Delete messages, contact_requests, and chats cleanly
  const chatIdList = Array.from(chatIds);
  if (chatIdList.length > 0) {
    await supabaseAdmin.from("messages").delete().in("chat_id", chatIdList);
    await supabaseAdmin.from("contact_requests").delete().in("chat_id", chatIdList);
    await supabaseAdmin.from("chats").delete().in("id", chatIdList);
  }

  // Delete owned QR codes / Notes
  const qrIdList = Array.from(ownedQrIds);
  if (qrIdList.length > 0) {
    await supabaseAdmin.from("qr_codes").delete().in("id", qrIdList);
  }

  // 6. Delete remaining contact requests, push subscriptions, pairing codes, challenges, and devices
  await supabaseAdmin.from("contact_requests").delete().eq("from_user", userId);
  await supabaseAdmin.from("contact_requests").delete().eq("to_user", userId);
  await supabaseAdmin.from("push_subscriptions").delete().eq("user_id", userId);

  if (ownedDeviceList.length > 0) {
    await supabaseAdmin.from("contact_requests").delete().in("from_device", ownedDeviceList);
    await supabaseAdmin.from("contact_requests").delete().in("to_device", ownedDeviceList);
    await supabaseAdmin.from("push_subscriptions").delete().in("device_id", ownedDeviceList);
    await supabaseAdmin.from("pairing_codes").delete().in("source_device", ownedDeviceList);
    await supabaseAdmin.from("pairing_codes").delete().in("claimed_by_device", ownedDeviceList);
    await supabaseAdmin.from("device_challenges").delete().in("device_id", ownedDeviceList);
    await supabaseAdmin.from("devices").delete().in("id", ownedDeviceList);
  }
  const { error: devDelErr } = await supabaseAdmin.from("devices").delete().eq("user_id", userId);
  if (devDelErr) {
    console.error("[account/delete] Failed to delete devices:", devDelErr);
  }

  // 7. Delete profile row & uploaded profile photos from Supabase Storage
  const { error: profDelErr } = await supabaseAdmin.from("profiles").delete().eq("id", userId);
  if (profDelErr) {
    console.error("[account/delete] Failed to delete profile:", profDelErr);
  }

  if (hasConfiguredSupabaseAdmin()) {
    try {
      const { data: files } = await supabaseAdmin.storage
        .from("profile-photos")
        .list(userId, { limit: 1000 });
      if (files && files.length > 0) {
        const paths = files.map((f) => `${userId}/${f.name}`);
        await supabaseAdmin.storage.from("profile-photos").remove(paths);
      }
    } catch {
      // Non-fatal if bucket does not exist or has no objects
    }

    // 8. Delete the Supabase Auth user record
    const { error: authDelErr } = await supabaseAdmin.auth.admin.deleteUser(userId);
    if (authDelErr) {
      console.error("[account/delete] Failed to delete auth user:", authDelErr);
      throw createError({
        statusCode: 500,
        statusMessage: "Could not complete account deletion. Please try again.",
      });
    }
  }

  // 9. Notify any other concurrently signed-in devices of this user to wipe & rotate
  void broadcastInboxNotification({
    deviceIds: ownedDeviceList.filter((id) => id !== identity.deviceId),
    userIds: [userId],
    event: {
      id: `account-deleted-${userId}-${Date.now()}`,
      type: "account_deleted",
      title: "Account deleted",
      body: "This DropNote account was permanently deleted.",
      url: "/",
      createdAt: new Date().toISOString(),
      senderDeviceId: identity.deviceId,
      senderUserId: userId,
    },
  }).catch(() => {});

  // 10. Clear device session cookie
  deleteCookie(event, DEVICE_COOKIE, { path: "/" });

  return {
    ok: true,
    deletedChats: chatIdList.length,
    deletedSpaces: hostedSpaceMap.size,
    deletedNotes: qrIdList.length,
    deletedDevices: ownedDeviceList.length,
  };
});
