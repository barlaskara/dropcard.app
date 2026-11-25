import { z } from "zod";
import { broadcastChatState, broadcastInboxNotification } from "../../utils/realtime";

const schema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "sparks:claim", 25, 60_000);
  const data = await readValidatedBodySafe(event, schema, {
    fallbackMessage: "Invalid claim request.",
  });
  const identity = await requireIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;

  const cleanCode = data.shortId.trim();
  const codeVariants = Array.from(new Set([cleanCode, cleanCode.toLowerCase(), cleanCode.toUpperCase()]));
  const { data: qr } = await supabaseAdmin
    .from("qr_codes")
    .select("*")
    .in("short_id", codeVariants)
    .maybeSingle();

  if (!qr) throw createError({ statusCode: 404, statusMessage: "This note no longer exists or has expired." });
  if (qr.kind === "contact") {
    throw createError({
      statusCode: 400,
      statusMessage: "That's a personal code — use Scan to send a connect request.",
    });
  }
  if (qr.locked) throw createError({ statusCode: 403, statusMessage: "This note was locked by its creator." });
  if (new Date(qr.expires_at).getTime() <= Date.now()) {
    await cleanupQrNote(qr.id, { pruneExpiredDevices: true });
    throw createError({ statusCode: 410, statusMessage: "This note has expired." });
  }

  const isOwner =
    qr.owner_id != null
      ? Boolean(identity.userId && qr.owner_id === identity.userId)
      : qr.owner_anon_token === anonToken ||
        (identity.deviceId != null && qr.owner_device_id === identity.deviceId);

  if (!isOwner && qr.lat != null && qr.lng != null && qr.radius_m != null) {
    if (data.lat == null || data.lng == null) {
      throw createError({
        statusCode: 400,
        statusMessage: `Location check required: enable GPS within ${qr.radius_m} m of this spot to open this Note.`,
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
      "id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at, expires_at, last_activity_at",
    )
    .eq("qr_code_id", qr.id)
    .order("created_at", { ascending: true });

  const nowMs = Date.now();
  const activeExisting: NonNullable<typeof existing> = [];
  for (const c of existing ?? []) {
    if (isChatExpired(c, nowMs)) {
      await cleanupChatArtifacts({
        chatId: c.id,
        qrCodeId: c.qr_code_id ?? qr.id,
        wasPendingUnjoined:
          c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
        pruneExpiredDevices: true,
      }).catch(() => {});
    } else {
      activeExisting.push(c);
    }
  }

  const mine = activeExisting.find((c) => slotFor(c, identity) !== null);
  if (mine) {
    return {
      chatId: mine.id,
      role: slotFor(mine, identity) ?? ("b" as const),
    };
  }

  const pending = activeExisting.find(
    (c) => c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
  );

  if (isOwner) {
    if (pending) return { chatId: pending.id, role: "a" as const };
    if (activeExisting.length > 0) return { chatId: activeExisting[0]!.id, role: "a" as const };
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
    if (bindErr) throw createError({ statusCode: 500, statusMessage: "Could not join chat." });

    await supabaseAdmin
      .from("qr_codes")
      .update({ claims_used: (qr.claims_used ?? 0) + 1 })
      .eq("id", qr.id);

    if (qr.owner_device_id || qr.owner_id) {
      const noteLabel = qr.label ?? qr.short_id;
      void broadcastChatState(pending.id, "note_claimed", {
        chatId: pending.id,
        waiting_for_join: false,
      }).catch(() => {});
      void broadcastInboxNotification({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        event: {
          id: `note-claim-${pending.id}-${Date.now()}`,
          type: "note_claimed",
          title: "Someone joined your Note!",
          body: `Your Note "${noteLabel}" just opened a 48h chat.`,
          url: `/chat/${pending.id}`,
          createdAt: new Date().toISOString(),
          chatId: pending.id,
          senderDeviceId: identity.deviceId,
          senderUserId: identity.userId,
        },
      }).catch(() => {});
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Note!",
          body: `Your Note "${noteLabel}" just opened a 48h chat.`,
          url: `/chat/${pending.id}`,
          tag: `chat-${pending.id}`,
        },
      }).catch(() => {});
    }

    return { chatId: pending.id, role: "b" as const };
  }

  if (activeExisting.length >= qr.claim_limit) {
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
  if (error || !chat) throw createError({ statusCode: 500, statusMessage: "Could not open chat." });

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
      const noteLabel = qr.label ?? qr.short_id;
      void broadcastInboxNotification({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        event: {
          id: `note-claim-${chat.id}-${Date.now()}`,
          type: "note_claimed",
          title: "Someone joined your Note!",
          body: `Your Note "${noteLabel}" just opened a 48h chat.`,
          url: `/chat/${chat.id}`,
          createdAt: new Date().toISOString(),
          chatId: chat.id,
          senderDeviceId: identity.deviceId,
          senderUserId: identity.userId,
        },
      }).catch(() => {});
      void notifyDevicesPush({
        deviceIds: [qr.owner_device_id],
        userIds: [qr.owner_id],
        payload: {
          title: "Someone joined your Note!",
          body: `Your Note "${noteLabel}" just opened a 48h chat.`,
          url: `/chat/${chat.id}`,
          tag: `chat-${chat.id}`,
        },
      }).catch(() => {});
    }
  }

  return { chatId: chat.id, role: isOwner ? ("a" as const) : ("b" as const) };
});
