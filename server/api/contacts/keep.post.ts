import { z } from "zod";
import { broadcastChatState, broadcastInboxNotification } from "../../utils/realtime";

const schema = z.object({
  chatId: z.string().uuid(),
  keep: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);

  const { data: chat } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, qr_code_id, keep_a, keep_b, expires_at, last_activity_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id",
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

  const keepA = slot === "a" ? data.keep : !!chat.keep_a;
  const keepB = slot === "b" ? data.keep : !!chat.keep_b;
  const promote = keepA && keepB;

  const { error } = await supabaseAdmin
    .from("chats")
    .update({
      keep_a: keepA,
      keep_b: keepB,
      ...(promote
        ? { kind: "contact", expires_at: null, last_activity_at: new Date().toISOString() }
        : {}),
    })
    .eq("id", chat.id);
  if (error) throw createError({ statusCode: 500, statusMessage: "Could not update chat." });

  const nextKind = (promote ? "contact" : (chat.kind ?? "note")) as "note" | "contact";

  void broadcastChatState(chat.id, "keep_updated", {
    chatId: chat.id,
    kind: nextKind,
    keep_a: keepA,
    keep_b: keepB,
    actorSlot: slot,
  }).catch(() => {});

  const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
  const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
  if (data.keep && (targetDeviceId || targetUserId)) {
    void broadcastInboxNotification({
      deviceIds: [targetDeviceId],
      userIds: [targetUserId],
      event: {
        id: `keep-${chat.id}-${slot}-${Date.now()}`,
        type: "chat_keep",
        title: promote ? "Chat saved as Contact!" : "Keep request received",
        body: promote
          ? "Both of you tapped Keep — this conversation is now permanent."
          : "They tapped Keep on your 48h chat. Tap Keep to save it permanently.",
        url: `/chat/${chat.id}`,
        createdAt: new Date().toISOString(),
        chatId: chat.id,
        promoted: promote,
        senderDeviceId: identity.deviceId,
        senderUserId: identity.userId,
      },
    }).catch(() => {});
  }

  return {
    my_keep: data.keep,
    their_keep: slot === "a" ? keepB : keepA,
    kind: nextKind,
  };
});
