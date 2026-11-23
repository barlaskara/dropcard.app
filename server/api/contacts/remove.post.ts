import { z } from "zod";
import { broadcastChatState, broadcastInboxNotification } from "../../utils/realtime";

const schema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);

  const { data: chat } = await supabaseAdmin
    .from("chats")
    .select(
      "id, qr_code_id, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id",
    )
    .eq("id", data.chatId)
    .maybeSingle();
  if (!chat) return { ok: true };

  const slot = slotFor(chat, identity);
  if (!slot) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });

  await cleanupChatArtifacts({
    chatId: chat.id,
    qrCodeId: chat.qr_code_id,
    wasPendingUnjoined:
      chat.anon_token_b == null && chat.device_b == null && chat.participant_b_id == null,
  });

  void broadcastChatState(chat.id, "chat_removed", { chatId: chat.id }).catch(() => {});
  void broadcastInboxNotification({
    deviceIds: [chat.device_a, chat.device_b],
    userIds: [chat.participant_a_id, chat.participant_b_id],
    event: {
      id: `chat-removed-${chat.id}-${Date.now()}`,
      type: "chat_removed",
      title: "Conversation closed",
      body: "This conversation was removed.",
      url: "/chats",
      createdAt: new Date().toISOString(),
      chatId: chat.id,
      senderDeviceId: identity.deviceId,
      senderUserId: identity.userId,
    },
  }).catch(() => {});

  return { ok: true };
});
