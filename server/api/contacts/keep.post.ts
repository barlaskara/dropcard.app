import { z } from "zod";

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
      "id, kind, keep_a, keep_b, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id",
    )
    .eq("id", data.chatId)
    .maybeSingle();
  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found." });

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

  return {
    my_keep: data.keep,
    their_keep: slot === "a" ? keepB : keepA,
    kind: (promote ? "contact" : (chat.kind ?? "note")) as "note" | "contact",
  };
});
