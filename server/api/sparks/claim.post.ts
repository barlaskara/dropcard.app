import { z } from "zod";

const schema = z.object({
  shortId: z.string().min(3).max(16),
  anonToken: z.string().min(16).max(128).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  const parsed = schema.safeParse(await readBody(event));
  if (!parsed.success) {
    throw createError({ statusCode: 400, statusMessage: "Invalid claim request." });
  }
  const data = parsed.data;
  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;

  const cleanCode = data.shortId.trim();
  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select("*")
    .or(`short_id.ilike.${cleanCode},code.eq.${cleanCode},approval_code.eq.${cleanCode}`)
    .maybeSingle();

  if (!qr) throw createError({ statusCode: 404, statusMessage: "This note no longer exists or has expired." });
  if (qr.kind === "contact") {
    throw createError({
      statusCode: 400,
      statusMessage: "That's a personal code — use Scan to send a connect request.",
    });
  }
  if (qr.locked) throw createError({ statusCode: 403, statusMessage: "This note was locked by its creator." });
  if (new Date(qr.expires_at).getTime() < Date.now()) {
    await cleanupQrNote(qr.id);
    throw createError({ statusCode: 410, statusMessage: "This note has expired." });
  }

  const isOwner =
    qr.owner_anon_token === anonToken ||
    (identity.deviceId != null && qr.owner_device_id === identity.deviceId) ||
    (identity.userId != null && qr.owner_id === identity.userId);

  if (!isOwner && qr.lat != null && qr.lng != null && qr.radius_m != null) {
    if (data.lat == null || data.lng == null) {
      throw createError({
        statusCode: 400,
        statusMessage: `Location check required: enable GPS within ${qr.radius_m} m of this spot to open this spark.`,
      });
    }
    const dist = metresBetween(data.lat, data.lng, qr.lat, qr.lng);
    if (dist > qr.radius_m + 50) {
      throw createError({
        statusCode: 403,
        statusMessage: `You're about ${dist} m away. Move within ${qr.radius_m} m of ${qr.location_label || "this spot"} to unlock.`,
      });
    }
  }

  const { data: existing } = await supabaseAdmin
    .from("chats")
    .select(
      "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at",
    )
    .eq("qr_code_id", qr.id)
    .order("created_at", { ascending: true });

  const mine = existing?.find((c) => slotFor(c, identity) !== null);
  if (mine) {
    return {
      chatId: mine.id,
      role: slotFor(mine, identity) ?? ("b" as const),
    };
  }

  const pending = existing?.find(
    (c) => c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
  );

  if (isOwner) {
    if (pending) return { chatId: pending.id, role: "a" as const };
    if (existing && existing.length > 0) return { chatId: existing[0]!.id, role: "a" as const };
  }

  if (pending && !isOwner) {
    const bothSignedIn = Boolean(pending.participant_a_id && identity.userId);
    const { error: bindErr } = await supabaseAdmin
      .from("chats")
      .update({
        anon_token_b: anonToken,
        device_b: identity.deviceId,
        participant_b_id: identity.userId,
        ...(bothSignedIn && !pending.bound_at ? { bound_at: new Date().toISOString() } : {}),
      })
      .eq("id", pending.id);
    if (bindErr) throw createError({ statusCode: 500, statusMessage: bindErr.message });

    await supabaseAdmin
      .from("qr_codes")
      .update({ claims_used: (qr.claims_used ?? 0) + 1 })
      .eq("id", qr.id);

    if (qr.owner_device_id || qr.owner_id) {
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Spark!",
          body: `Your Spark "${qr.label ?? qr.short_id}" just opened a 48h chat.`,
          url: `/chat/${pending.id}`,
          tag: `chat-${pending.id}`,
        },
      }).catch(() => {});
    }

    return { chatId: pending.id, role: "b" as const };
  }

  if ((existing?.length ?? 0) >= qr.claim_limit) {
    throw createError({ statusCode: 409, statusMessage: "This note has already reached its claim limit." });
  }

  const ownerToken = qr.owner_anon_token ?? anonToken;
  const { data: chat, error } = await supabaseAdmin
    .from("chats")
    .insert({
      qr_code_id: qr.id,
      anon_token_a: ownerToken,
      anon_token_b: isOwner ? null : anonToken,
      device_a: qr.owner_device_id ?? null,
      device_b: isOwner ? null : identity.deviceId,
      participant_a_id: qr.owner_id ?? (isOwner ? identity.userId : null),
      participant_b_id: isOwner ? null : identity.userId,
      kind: "note",
      expires_at: qr.expires_at,
    })
    .select("id")
    .single();
  if (error || !chat) throw createError({ statusCode: 500, statusMessage: error?.message ?? "Could not open chat." });

  if (qr.message?.trim()) {
    await supabaseAdmin.from("messages").insert({
      chat_id: chat.id,
      sender_slot: "a",
      body: qr.message.trim(),
    });
  }

  if (!isOwner) {
    await supabaseAdmin
      .from("qr_codes")
      .update({ claims_used: (qr.claims_used ?? 0) + 1 })
      .eq("id", qr.id);

    if (qr.owner_device_id || qr.owner_id) {
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Spark!",
          body: `Your Spark "${qr.label ?? qr.short_id}" just opened a 48h chat.`,
          url: `/chat/${chat.id}`,
          tag: `chat-${chat.id}`,
        },
      }).catch(() => {});
    }
  }

  return { chatId: chat.id, role: isOwner ? ("a" as const) : ("b" as const) };
});
