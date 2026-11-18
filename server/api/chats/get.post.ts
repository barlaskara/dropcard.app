import { z } from "zod";

const ANON_PREVIEW_LIMIT = 4;
const schema = z.object({
  chatId: z.string().uuid(),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const parsed = schema.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid chat ID." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;

  const { data: chat } = await supabaseAdmin
    .from("chats")
    .select(
      "*, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
    )
    .eq("id", data.chatId)
    .maybeSingle();

  if (!chat) throw createError({ statusCode: 404, statusMessage: "Chat not found or expired." });
  if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
    await cleanupChatArtifacts({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: chat.anon_token_b == null,
    });
    throw createError({ statusCode: 410, statusMessage: "Chat expired." });
  }

  let role = slotFor(chat, identity);
  if (!role && chat.anon_token_b == null) {
    const { error } = await supabaseAdmin
      .from("chats")
      .update({
        anon_token_b: anonToken,
        device_b: identity.deviceId,
        participant_b_id: identity.userId,
      })
      .eq("id", chat.id);
    if (!error) role = "b";
  }
  if (!role) throw createError({ statusCode: 403, statusMessage: "You don't have access to this chat." });

  const { data: messages } = await supabaseAdmin
    .from("messages")
    .select("id, sender_slot, body, created_at")
    .eq("chat_id", chat.id)
    .order("created_at", { ascending: true });

  const bound = chat.bound_at != null;
  const qrMeta = chat.qr_codes as {
    message?: string;
    short_id?: string;
    label?: string;
    claim_limit?: number;
    claims_used?: number;
    doodle_hex?: string | null;
    radius_m?: number | null;
    location_label?: string | null;
  } | null;

  const dbMessages = messages ?? [];
  const openerText = qrMeta?.message?.trim() || null;
  const hasOpenerInMessages =
    !openerText || dbMessages.some((m) => m.sender_slot === "a" && m.body.trim() === openerText);

  const normalizedMessages = hasOpenerInMessages
    ? dbMessages
    : [
        {
          id: `opener-${chat.id}`,
          sender_slot: "a",
          body: openerText!,
          created_at: chat.created_at,
        },
        ...dbMessages,
      ];

  const msgCount = normalizedMessages.length;

  const waitingForJoin =
    (chat.kind ?? "note") === "note" &&
    chat.anon_token_b == null &&
    chat.device_b == null &&
    chat.participant_b_id == null;

  return {
    chat: {
      id: chat.id,
      expires_at: chat.expires_at,
      bound,
      waiting_for_join: waitingForJoin,
      opener_message: openerText,
      short_id: qrMeta?.short_id ?? null,
      label: qrMeta?.label ?? null,
      doodle_hex: qrMeta?.doodle_hex ?? null,
      radius_m: qrMeta?.radius_m ?? null,
      location_label: qrMeta?.location_label ?? null,
      claim_limit: qrMeta?.claim_limit ?? null,
      claims_used: qrMeta?.claims_used ?? null,
      kind: (chat.kind ?? "note") as "note" | "contact",
      my_keep: role === "a" ? !!chat.keep_a : !!chat.keep_b,
      their_keep: role === "a" ? !!chat.keep_b : !!chat.keep_a,
      last_activity_at: chat.last_activity_at,
      peer_name: null as string | null,
    },
    role,
    messages: normalizedMessages,
    paywall: false,
    suggestSync: !bound && msgCount > ANON_PREVIEW_LIMIT,
  };
});
