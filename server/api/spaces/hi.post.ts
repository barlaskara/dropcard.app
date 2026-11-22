import { z } from "zod";
import { broadcastInboxNotification } from "../../utils/realtime";
import {
  computeAccountBalances,
  parseDevicePresence,
  serializeDevicePresence,
} from "../../utils/spaces";
import { HI_REFUND_MS } from "~~/shared/matchbox/types";

const schema = z.object({
  toDeviceId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:hi", 30, 60_000);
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
    throw createError({ statusCode: 404, statusMessage: "That visitor is no longer in range." });
  }
  if (peer.user_id === auth.userId) {
    throw createError({ statusCode: 400, statusMessage: "That's your own account." });
  }

  // Enforce rolling 24h Hi balance (10 His)
  const account = await computeAccountBalances(auth.userId);
  const alreadySent =
    account.activeHiTargetDevices.has(peer.id) || account.activeHiTargetUsers.has(peer.user_id);

  if (!alreadySent && account.balance.hiRemaining <= 0) {
    throw createError({
      statusCode: 429,
      statusMessage: "No Hi balance left — unanswered His refund automatically after 24 hours.",
    });
  }

  const nowMs = Date.now();
  const myMeta = parseDevicePresence(me.label);
  const nextHiTo = Array.from(new Set([...(myMeta.hiTo ?? []), peer.id]));
  const nextHiLog = alreadySent
    ? (myMeta.hiLog ?? [])
    : [
        ...(myMeta.hiLog ?? []).filter((e) => nowMs - e.at < HI_REFUND_MS * 2),
        { toDeviceId: peer.id, toUserId: peer.user_id, at: nowMs },
      ];

  await supabaseAdmin
    .from("devices")
    .update({
      label: serializeDevicePresence({ ...myMeta, hiTo: nextHiTo, hiLog: nextHiLog }),
      user_id: auth.userId,
    })
    .eq("id", me.id);

  // Check if any device belonging to the peer sent a Hi to caller (device or user)
  const { data: peerDevices } = await supabaseAdmin
    .from("devices")
    .select("id, label")
    .eq("user_id", peer.user_id);

  let isMutual = false;
  for (const pd of peerDevices ?? []) {
    const pMeta = parseDevicePresence(pd.label);
    if ((pMeta.hiTo ?? []).includes(me.id)) {
      isMutual = true;
      break;
    }
    if (
      (pMeta.hiLog ?? []).some(
        (e) =>
          nowMs - e.at < HI_REFUND_MS &&
          (e.toDeviceId === me.id || e.toUserId === auth.userId),
      )
    ) {
      isMutual = true;
      break;
    }
  }

  const updatedAccount = await computeAccountBalances(auth.userId);

  if (!isMutual) {
    return {
      status: "sent" as const,
      chatId: null as string | null,
      balance: updatedAccount.balance,
    };
  }

  const { data: existingChats } = await supabaseAdmin
    .from("chats")
    .select("id, device_a, device_b, participant_a_id, participant_b_id, expires_at")
    .or(`participant_a_id.eq.${auth.userId},participant_b_id.eq.${auth.userId}`);

  const existing = (existingChats ?? []).find(
    (c) =>
      (c.participant_a_id === peer.user_id ||
        c.participant_b_id === peer.user_id ||
        c.device_a === peer.id ||
        c.device_b === peer.id) &&
      (!c.expires_at || new Date(c.expires_at).getTime() > nowMs),
  );
  if (existing) {
    return { status: "mutual" as const, chatId: existing.id, balance: updatedAccount.balance };
  }

  const { data: createdChat, error } = await supabaseAdmin
    .from("chats")
    .insert({
      kind: "note",
      device_a: me.id,
      device_b: peer.id,
      participant_a_id: auth.userId,
      participant_b_id: peer.user_id,
      anon_token_a: me.legacy_anon_token ?? identity.anonToken,
      anon_token_b: peer.legacy_anon_token ?? `device:${peer.id}`,
      bound_at: new Date().toISOString(),
    })
    .select("id")
    .single();

  if (error || !createdChat) {
    throw createError({
      statusCode: 500,
      statusMessage: "Could not open mutual chat.",
    });
  }

  void broadcastInboxNotification({
    deviceIds: [peer.id],
    userIds: [peer.user_id],
    event: {
      id: `mutual-hi-${createdChat.id}`,
      type: "mutual_hi",
      title: "It's a mutual Hi!",
      body: "Someone nearby said Hi back — tap to open your 48h chat.",
      url: `/chat/${createdChat.id}`,
      createdAt: new Date().toISOString(),
      chatId: createdChat.id,
      senderDeviceId: identity.deviceId,
      senderUserId: auth.userId,
    },
  }).catch(() => {});

  void notifyDevicesPush({
    deviceIds: [peer.id],
    userIds: [peer.user_id],
    payload: {
      title: "It's a mutual Hi!",
      body: "Someone nearby said Hi back — tap to open your 48h chat.",
      url: `/chat/${createdChat.id}`,
      tag: `chat-${createdChat.id}`,
    },
  }).catch(() => {});

  return {
    status: "mutual" as const,
    chatId: createdChat.id,
    balance: updatedAccount.balance,
  };
});
