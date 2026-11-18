import { z } from "zod";

const schema = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional(),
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
    wasPendingUnjoined: chat.anon_token_b == null,
  });
  return { ok: true };
});
