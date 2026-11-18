import { z } from "zod";

const schema = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional(),
  body: z.string().trim().min(1).max(500),
});

export default defineEventHandler(async (event) => {
  const parsed = schema.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid message." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);

  const { data: chat } = await supabaseAdmin
    .from("chats")
    .select(
      "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, expires_at",
    )
    .eq("id", data.chatId)
    .maybeSingle();

  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found." });
  if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
    await cleanupChatArtifacts({ chatId: chat.id });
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
    throw createError({ statusCode: 500, statusMessage: error?.message ?? "Could not send message." });
  }

  await supabaseAdmin
    .from("chats")
    .update({ last_activity_at: new Date().toISOString() })
    .eq("id", chat.id);

  const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
  const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
  if (targetDeviceId || targetUserId) {
    void notifyDevicesPush({
      deviceIds: [targetDeviceId],
      userIds: [targetUserId],
      payload: {
        title: "New message on Matchbox",
        body: data.body,
        url: `/chat/${chat.id}`,
        tag: `chat-${chat.id}`,
      },
    }).catch(() => {});
  }

  return {
    ok: true as const,
    paywall: false as const,
    message: {
      id: inserted.id,
      sender_slot: inserted.sender_slot,
      body: inserted.body,
      created_at: inserted.created_at,
    },
  };
});
