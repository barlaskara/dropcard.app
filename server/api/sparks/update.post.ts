import { z } from "zod";

const schema = z.object({
  shortId: safeShortIdSchema.optional(),
  chatId: z.string().uuid().optional(),
  message: z.string().trim().min(1, "Secret note cannot be empty.").max(280, "Secret note is too long (max 280 characters)."),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid update request.",
  });
  if (!data.shortId && !data.chatId) {
    throw createError({ statusCode: 400, statusMessage: "Must provide shortId or chatId." });
  }

  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;

  let qrRow: any = null;

  if (data.shortId) {
    const clean = data.shortId.trim();
    const variants = Array.from(new Set([clean, clean.toLowerCase(), clean.toUpperCase()]));
    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("*")
      .in("short_id", variants)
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
    qrRow.owner_id != null
      ? Boolean(identity.userId && qrRow.owner_id === identity.userId)
      : qrRow.owner_anon_token === anonToken ||
        (identity.deviceId != null && qrRow.owner_device_id === identity.deviceId);

  if (!isOwner) {
    throw createError({
      statusCode: 403,
      statusMessage: "Only the creator can edit this secret note.",
    });
  }

  const nowMs = Date.now();
  if (qrRow.expires_at && new Date(qrRow.expires_at).getTime() <= nowMs) {
    await cleanupQrNote(qrRow.id, { pruneExpiredDevices: true });
    throw createError({ statusCode: 410, statusMessage: "This secret note has expired." });
  }

  // Update note in qr_codes
  const { error: updateErr } = await supabaseAdmin
    .from("qr_codes")
    .update({ message: data.message })
    .eq("id", qrRow.id);

  if (updateErr) {
    throw createError({ statusCode: 500, statusMessage: "Could not update secret note." });
  }

  // If active chats already exist for this qr_code, update the opener message in messages table
  const { data: chats } = await supabaseAdmin
    .from("chats")
    .select("id, kind, expires_at, last_activity_at")
    .eq("qr_code_id", qrRow.id);

  for (const c of chats ?? []) {
    if (isChatExpired(c, nowMs)) continue;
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

  return {
    success: true,
    message: data.message,
    shortId: qrRow.short_id,
  };
});
