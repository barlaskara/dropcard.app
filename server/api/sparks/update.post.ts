import { z } from "zod";

const schema = z.object({
  shortId: z.string().optional(),
  chatId: z.string().optional(),
  message: z.string().trim().min(1, "Secret note cannot be empty.").max(280, "Secret note is too long (max 280 characters)."),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const parsed = schema.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage: parsed.error.issues[0]?.message || "Invalid update request.",
    });
  }
  const data = parsed.data;
  if (!data.shortId && !data.chatId) {
    throw createError({ statusCode: 400, statusMessage: "Must provide shortId or chatId." });
  }

  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;

  let qrRow: any = null;

  if (data.shortId) {
    const clean = data.shortId.trim();
    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("*")
      .or(`short_id.ilike.${clean},code.eq.${clean},approval_code.eq.${clean}`)
      .maybeSingle();
    if (qr) {
      qrRow = qr;
    }
  }

  if (!qrRow && data.chatId) {
    const { data: chat } = await supabaseAdmin
      .from("chats")
      .select("qr_code_id, anon_token_a, device_a, participant_a_id")
      .eq("id", data.chatId)
      .maybeSingle();
    if (chat?.qr_code_id) {
      const { data: qr } = await supabaseAdmin
        .from("qr_codes")
        .select("*")
        .eq("id", chat.qr_code_id)
        .maybeSingle();
      if (qr) {
        qrRow = qr;
      }
    }
  }

  if (!qrRow) {
    throw createError({ statusCode: 404, statusMessage: "Secret note not found or expired." });
  }

  // Permission check: only the owner can edit their secret note
  const isOwner =
    qrRow.owner_anon_token === anonToken ||
    (identity.deviceId != null && qrRow.owner_device_id === identity.deviceId) ||
    (identity.userId != null && qrRow.owner_id === identity.userId);

  if (!isOwner) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only the creator can edit this secret note.",
    });
  }

  // Update note in qr_codes
  const { error: updateErr } = await supabaseAdmin
    .from("qr_codes")
    .update({ message: data.message })
    .eq("id", qrRow.id);

  if (updateErr) {
    throw createError({ statusCode: 500, statusMessage: updateErr.message });
  }

  // If chats already exist for this qr_code, update the opener message in messages table
  const { data: chats } = await supabaseAdmin
    .from("chats")
    .select("id")
    .eq("qr_code_id", qrRow.id);

  if (chats && chats.length > 0) {
    for (const c of chats) {
      const { data: firstMsg } = await supabaseAdmin
        .from("messages")
        .select("id")
        .eq("chat_id", c.id)
        .eq("sender_slot", "a")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (firstMsg) {
        await supabaseAdmin
          .from("messages")
          .update({ body: data.message })
          .eq("id", firstMsg.id);
      }
    }
  }

  return {
    success: true,
    message: data.message,
    shortId: qrRow.short_id,
    approvalCode: qrRow.approval_code || qrRow.code || qrRow.short_id,
  };
});
