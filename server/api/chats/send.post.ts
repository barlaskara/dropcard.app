import { z } from "zod";
import { broadcastChatMessage, broadcastInboxNotification } from "../../utils/realtime";

const schema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
  body: z.string().trim().min(1).max(500),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "chats:send", 40, 60_000);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid message.",
  });
  const identity = await requireIdentity(event, data.anonToken);

  const { data: chat } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, expires_at, last_activity_at",
    )
    .eq("id", data.chatId)
    .maybeSingle();

  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found." });
  if (isChatExpired(chat)) {
    await cleanupChatArtifacts({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined:
        chat.anon_token_b == null && chat.device_b == null && chat.participant_b_id == null,
      pruneExpiredDevices: true,
    });
    throw createError({ statusCode: 410, statusMessage: "Chat expired." });
  }

  const slot = slotFor(chat, identity);
  if (!slot) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });

  const { data: inserted, error } = await supabaseAdmin
    .from("messages")
    .insert({ chat_id: chat.id, sender_slot: slot, body: data.body })
    .select("id, sender_slot, body, created_at")
    .single();
  if (error || !inserted) {
    throw createError({ statusCode: 500, statusMessage: "Could not send message." });
  }

  await supabaseAdmin
    .from("chats")
    .update({ last_activity_at: new Date().toISOString() })
    .eq("id", chat.id);

  const sentMessage = {
    id: inserted.id,
    sender_slot: inserted.sender_slot,
    body: inserted.body,
    created_at: inserted.created_at,
  };

  // Authoritative server-side Supabase Realtime delivery to active chat room
  void broadcastChatMessage(chat.id, sentMessage).catch(() => {});

  const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
  const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
  const senderDeviceId = slot === "a" ? chat.device_a : chat.device_b;
  const senderUserId = slot === "a" ? chat.participant_a_id : chat.participant_b_id;

  // Broadcast inbox notification to recipient AND sender's other devices (deduplicated by event ID)
  if (targetDeviceId || targetUserId || senderUserId) {
    void broadcastInboxNotification({
      deviceIds: [targetDeviceId, senderDeviceId],
      userIds: [targetUserId, senderUserId],
      event: {
        id: `msg-${inserted.id}`,
        type: "chat_message",
        title: "New message on Dropnote",
        body: data.body.slice(0, 140),
        url: `/chat/${chat.id}`,
        createdAt: inserted.created_at,
        chatId: chat.id,
        messageId: inserted.id,
        senderSlot: slot,
        senderDeviceId: identity.deviceId,
        senderUserId: identity.userId,
      },
    }).catch(() => {});
  }

  if (targetDeviceId || targetUserId) {
    void notifyDevicesPush({
      deviceIds: [targetDeviceId],
      userIds: [targetUserId],
      payload: {
        title: "New message on Dropnote",
        body: "You received a new private message — tap to open.",
        url: `/chat/${chat.id}`,
        tag: `chat-${chat.id}`,
      },
    }).catch(() => {});
  }

  return {
    ok: true as const,
    paywall: false as const,
    message: sentMessage,
  };
});
