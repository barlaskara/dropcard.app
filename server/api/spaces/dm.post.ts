import { z } from "zod";
import { broadcastChatMessage, broadcastInboxNotification } from "../../utils/realtime";
import {
  computeAccountBalances,
  parseDevicePresence,
  serializeDevicePresence,
} from "../../utils/spaces";
import { DM_REFUND_MS } from "~~/shared/matchbox/types";

const schema = z.object({
  toDeviceId: z.string().uuid(),
  note: z.string().trim().min(2, "Write a short opening note first.").max(240),
  spaceName: z.string().trim().max(48).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:dm", 15, 60_000);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Setting up your device identity — try again in a second.",
    });
  }
  if (identity.deviceId === data.toDeviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own device." });
  }

  const { data: devs } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, label, legacy_anon_token")
    .in("id", [identity.deviceId, data.toDeviceId]);

  const me = devs?.find((d) => d.id === identity.deviceId);
  const peer = devs?.find((d) => d.id === data.toDeviceId);
  if (!me || !peer || !peer.user_id) {
    throw createError({ statusCode: 404, statusMessage: "That visitor is no longer available." });
  }
  if (peer.user_id === auth.userId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own account." });
  }

  const nowMs = Date.now();

  // If an active chat already exists between these two accounts, open it directly
  const { data: existingChats } = await supabaseAdmin
    .from("chats")
    .select("id, device_a, device_b, participant_a_id, participant_b_id, expires_at")
    .or(`participant_a_id.eq.${auth.userId},participant_b_id.eq.${auth.userId}`);

  const activeChat = (existingChats ?? []).find(
    (c) =>
      (c.participant_a_id === peer.user_id ||
        c.participant_b_id === peer.user_id ||
        c.device_a === peer.id ||
        c.device_b === peer.id) &&
      (!c.expires_at || new Date(c.expires_at).getTime() > nowMs),
  );
  if (activeChat) {
    const account = await computeAccountBalances(auth.userId);
    return {
      status: "connected" as const,
      chatId: activeChat.id,
      requestId: null as string | null,
      balance: account.balance,
    };
  }

  // Check if peer already sent caller a pending request -> auto-accept & seed caller's note!
  const { data: incomingReq } = await supabaseAdmin
    .from("contact_requests")
    .select("id")
    .eq("from_user", peer.user_id)
    .eq("to_user", auth.userId)
    .eq("status", "pending")
    .maybeSingle();

  if (incomingReq) {
    const chatId = await acceptRequest(incomingReq.id);
    const nowIso = new Date().toISOString();
    const { data: insertedMsg } = await supabaseAdmin
      .from("messages")
      .insert({
        chat_id: chatId,
        sender_slot: "b",
        body: data.note,
        created_at: nowIso,
      })
      .select("id, sender_slot, body, created_at")
      .single();
    await supabaseAdmin.from("chats").update({ last_activity_at: nowIso }).eq("id", chatId);

    if (insertedMsg) {
      void broadcastChatMessage(chatId, insertedMsg).catch(() => {});
    }
    void broadcastInboxNotification({
      deviceIds: [peer.id],
      userIds: [peer.user_id],
      event: {
        id: `dm-accepted-${incomingReq.id}`,
        type: "contact_accepted",
        title: "You're connected!",
        body: data.note.slice(0, 120),
        url: `/chat/${chatId}`,
        createdAt: nowIso,
        chatId,
        requestId: incomingReq.id,
        kind: "dm",
        senderDeviceId: identity.deviceId,
        senderUserId: auth.userId,
      },
    }).catch(() => {});
    void notifyDevicesPush({
      deviceIds: [peer.id],
      userIds: [peer.user_id],
      payload: {
        title: "You're connected on Dropnote!",
        body: data.note.slice(0, 120),
        url: `/chat/${chatId}`,
        tag: `chat-${chatId}`,
      },
    }).catch(() => {});

    const account = await computeAccountBalances(auth.userId);
    return {
      status: "connected" as const,
      chatId,
      requestId: incomingReq.id,
      balance: account.balance,
    };
  }

  // Check if caller already has a pending request to this peer
  const { data: existingOutgoing } = await supabaseAdmin
    .from("contact_requests")
    .select("id")
    .eq("from_user", auth.userId)
    .eq("to_user", peer.user_id)
    .eq("status", "pending")
    .maybeSingle();

  if (existingOutgoing) {
    const account = await computeAccountBalances(auth.userId);
    return {
      status: "pending" as const,
      chatId: null as string | null,
      requestId: existingOutgoing.id,
      balance: account.balance,
    };
  }

  // Enforce rolling 24h Direct Message balance (3 DMs)
  const account = await computeAccountBalances(auth.userId);
  if (account.balance.dmRemaining <= 0) {
    throw createError({
      statusCode: 429,
      statusMessage:
        "No Direct Messages left — unanswered requests refund automatically after 24 hours.",
    });
  }

  // Create pending request in contact_requests
  const { data: createdReq, error } = await supabaseAdmin
    .from("contact_requests")
    .insert({
      from_device: me.id,
      to_device: peer.id,
      from_user: auth.userId,
      to_user: peer.user_id,
      status: "pending",
    })
    .select("id")
    .single();

  if (error || !createdReq) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not send Direct Message request.",
    });
  }

  // Record DM spend + opening note in caller's device presence metadata
  const myMeta = parseDevicePresence(me.label);
  const nextDmLog = [
    ...(myMeta.dmLog ?? []).filter((e) => nowMs - e.at < DM_REFUND_MS * 2),
    {
      toDeviceId: peer.id,
      toUserId: peer.user_id,
      requestId: createdReq.id,
      at: nowMs,
    },
  ];
  const nextDmNotes = {
    ...(myMeta.dmNotes ?? {}),
    [createdReq.id]: {
      note: data.note,
      at: nowMs,
      ...(data.spaceName ? { spaceName: data.spaceName } : {}),
    },
  };

  await supabaseAdmin
    .from("devices")
    .update({
      label: serializeDevicePresence({ ...myMeta, dmLog: nextDmLog, dmNotes: nextDmNotes }),
      user_id: auth.userId,
    })
    .eq("id", me.id);

  // Fetch caller's first name for notification
  const { data: myProfile } = await supabaseAdmin
    .from("profiles")
    .select("first_name")
    .eq("id", auth.userId)
    .maybeSingle();

  const senderLabel = myProfile?.first_name?.trim() || "Someone nearby";
  void broadcastInboxNotification({
    deviceIds: [peer.id],
    userIds: [peer.user_id],
    event: {
      id: `dm-req-${createdReq.id}`,
      type: "contact_request",
      title: `Message request from ${senderLabel}`,
      body: data.note.slice(0, 120),
      url: "/chats",
      createdAt: new Date().toISOString(),
      requestId: createdReq.id,
      kind: "dm",
      senderDeviceId: identity.deviceId,
      senderUserId: auth.userId,
    },
  }).catch(() => {});
  void notifyDevicesPush({
    deviceIds: [peer.id],
    userIds: [peer.user_id],
    payload: {
      title: `Message request from ${senderLabel}`,
      body: data.note.slice(0, 120),
      url: "/chats",
      tag: `dm-${createdReq.id}`,
    },
  }).catch(() => {});

  const updatedAccount = await computeAccountBalances(auth.userId);
  return {
    status: "pending" as const,
    chatId: null as string | null,
    requestId: createdReq.id,
    balance: updatedAccount.balance,
  };
});
