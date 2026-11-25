import { deleteCookie } from "h3";
import { z } from "zod";
import { cleanupPoolArtifacts } from "../../utils/cleanup";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";
import { broadcastChatState, broadcastInboxNotification } from "../../utils/realtime";
import { supabaseAdmin } from "../../utils/supabase";

const schema = z.object({
  confirm: z.literal("DELETE", {
    message: "Type DELETE to confirm deleting anonymous device data.",
  }),
  anonToken: safeAnonTokenSchema.optional(),
});

/**
 * Deletes strictly anonymous (`devices.user_id IS NULL`) device records,
 * unbound Notes/Contact QRs (`owner_id IS NULL`), and chats where the caller's
 * side is anonymous (`participant_x_id IS NULL`). Never touches email-backed accounts.
 */
export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "device:delete", 5, 60_000);

  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Type DELETE to confirm deleting anonymous device data.",
  });
  const identity = await resolveIdentity(event, data.anonToken);

  if (identity.userId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Signed-in accounts must use account deletion while signed in.",
    });
  }

  let verifiedDeviceId: string | null = null;
  let verifiedAnonToken: string | null = null;

  if (identity.deviceId) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .eq("id", identity.deviceId)
      .maybeSingle();

    if (dev?.user_id != null) {
      deleteCookie(event, DEVICE_COOKIE, { path: "/" });
      throw createError({
        statusCode: 403,
        statusMessage: "This device belongs to a signed-in account. Please reload.",
      });
    }
    if (dev) {
      verifiedDeviceId = dev.id;
      verifiedAnonToken = dev.legacy_anon_token ?? null;
    }
  }

  const fallbackUnboundToken = !verifiedAnonToken && data.anonToken ? data.anonToken : null;
  const anonTokensToCheck = Array.from(
    new Set([verifiedAnonToken, fallbackUnboundToken].filter((t): t is string => Boolean(t))),
  );

  // 1. Delete anonymous-only hosted Spaces (host_id IS NULL)
  const deletedSpaceIds = new Set<string>();
  if (verifiedDeviceId) {
    const { data: anonSpaces } = await supabaseAdmin
      .from("spaces")
      .select("id, short_id, host_id")
      .eq("host_device_id", verifiedDeviceId)
      .is("host_id", null);
    for (const sp of anonSpaces ?? []) {
      if (sp.short_id === "open" || sp.host_id != null) continue;
      deletedSpaceIds.add(sp.id);
      await cleanupPoolArtifacts(sp.id, sp.short_id).catch(() => {});
    }
  }

  // 2. Collect strictly unbound QR codes owned by this anonymous device/token
  const ownedQrIds = new Set<string>();
  if (verifiedDeviceId) {
    const { data: qrsByDev } = await supabaseAdmin
      .from("qr_codes")
      .select("id")
      .eq("owner_device_id", verifiedDeviceId)
      .is("owner_id", null);
    for (const q of qrsByDev ?? []) ownedQrIds.add(q.id);
  }
  for (const token of anonTokensToCheck) {
    const { data: qrsByTok } = await supabaseAdmin
      .from("qr_codes")
      .select("id")
      .eq("owner_anon_token", token)
      .is("owner_id", null)
      .is("owner_device_id", null);
    for (const q of qrsByTok ?? []) ownedQrIds.add(q.id);
  }

  // 3. Collect chats where caller's participant slot is strictly anonymous (participant_x_id IS NULL)
  const chatIds = new Set<string>();
  const peerNotifyTargets: Array<{
    chatId: string;
    deviceIds: Array<string | null>;
    userIds: Array<string | null>;
  }> = [];

  const maybeQueueChat = (c: {
    id: string;
    device_a: string | null;
    device_b: string | null;
    participant_a_id: string | null;
    participant_b_id: string | null;
  }) => {
    if (chatIds.has(c.id)) return;
    chatIds.add(c.id);
    peerNotifyTargets.push({
      chatId: c.id,
      deviceIds: [c.device_a, c.device_b],
      userIds: [c.participant_a_id, c.participant_b_id],
    });
  };

  if (verifiedDeviceId) {
    const { data: chatsA } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id")
      .eq("device_a", verifiedDeviceId)
      .is("participant_a_id", null);
    for (const c of chatsA ?? []) maybeQueueChat(c);

    const { data: chatsB } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id")
      .eq("device_b", verifiedDeviceId)
      .is("participant_b_id", null);
    for (const c of chatsB ?? []) maybeQueueChat(c);
  }

  for (const token of anonTokensToCheck) {
    const { data: tokA } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id")
      .eq("anon_token_a", token)
      .is("participant_a_id", null);
    for (const c of tokA ?? []) {
      if (!verifiedDeviceId || c.device_a == null || c.device_a === verifiedDeviceId) {
        maybeQueueChat(c);
      }
    }

    const { data: tokB } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id")
      .eq("anon_token_b", token)
      .is("participant_b_id", null);
    for (const c of tokB ?? []) {
      if (!verifiedDeviceId || c.device_b == null || c.device_b === verifiedDeviceId) {
        maybeQueueChat(c);
      }
    }
  }

  if (ownedQrIds.size > 0) {
    const { data: qrChats } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id")
      .in("qr_code_id", Array.from(ownedQrIds))
      .is("participant_a_id", null);
    for (const c of qrChats ?? []) maybeQueueChat(c);
  }

  const chatIdList = Array.from(chatIds);
  if (chatIdList.length > 0) {
    await supabaseAdmin.from("messages").delete().in("chat_id", chatIdList);
    await supabaseAdmin.from("contact_requests").delete().in("chat_id", chatIdList);
    await supabaseAdmin.from("chats").delete().in("id", chatIdList);

    for (const target of peerNotifyTargets) {
      void broadcastChatState(target.chatId, "chat_removed", { chatId: target.chatId }).catch(
        () => {},
      );
      void broadcastInboxNotification({
        deviceIds: target.deviceIds,
        userIds: target.userIds,
        event: {
          id: `chat-removed-${target.chatId}-${Date.now()}`,
          type: "chat_removed",
          title: "Conversation closed",
          body: "This conversation was removed.",
          url: "/chats",
          createdAt: new Date().toISOString(),
          chatId: target.chatId,
          senderDeviceId: verifiedDeviceId,
          senderUserId: null,
        },
      }).catch(() => {});
    }
  }

  // 4. Delete owned unbound QR codes
  const qrIdList = Array.from(ownedQrIds);
  if (qrIdList.length > 0) {
    await supabaseAdmin
      .from("qr_codes")
      .delete()
      .in("id", qrIdList)
      .is("owner_id", null);
  }

  // 5. Delete remaining anonymous device records & unbound artifacts atomically (user_id IS NULL)
  if (verifiedDeviceId) {
    await supabaseAdmin
      .from("contact_requests")
      .delete()
      .eq("from_device", verifiedDeviceId)
      .is("from_user", null);
    await supabaseAdmin
      .from("contact_requests")
      .delete()
      .eq("to_device", verifiedDeviceId)
      .is("to_user", null);
    await supabaseAdmin
      .from("pool_checkins")
      .delete()
      .eq("device_id", verifiedDeviceId)
      .is("user_id", null);
    await supabaseAdmin
      .from("push_subscriptions")
      .delete()
      .eq("device_id", verifiedDeviceId)
      .is("user_id", null);
    await supabaseAdmin.from("pairing_codes").delete().eq("source_device", verifiedDeviceId);
    await supabaseAdmin
      .from("pairing_codes")
      .update({ claimed_by_device: null })
      .eq("claimed_by_device", verifiedDeviceId);
    await supabaseAdmin.from("device_challenges").delete().eq("device_id", verifiedDeviceId);
    await supabaseAdmin
      .from("devices")
      .delete()
      .eq("id", verifiedDeviceId)
      .is("user_id", null);
  }

  deleteCookie(event, DEVICE_COOKIE, { path: "/" });

  return {
    ok: true as const,
    deletedChats: chatIdList.length,
    deletedNotes: qrIdList.length,
    deletedSpaces: deletedSpaceIds.size,
  };
});
