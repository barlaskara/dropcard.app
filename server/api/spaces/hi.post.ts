import { z } from "zod";
import { parseDevicePresence, serializeDevicePresence } from "../../utils/spaces";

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

  const myMeta = parseDevicePresence(me.label);
  const nextHiTo = Array.from(new Set([...(myMeta.hiTo ?? []), data.toDeviceId]));
  await supabaseAdmin
    .from("devices")
    .update({ label: serializeDevicePresence({ ...myMeta, hiTo: nextHiTo }), user_id: auth.userId })
    .eq("id", me.id);

  const peerMeta = parseDevicePresence(peer.label);
  const isMutual = (peerMeta.hiTo ?? []).includes(me.id);
  if (!isMutual) {
    return { status: "sent" as const, chatId: null as string | null };
  }

  const { data: existingChats } = await supabaseAdmin
    .from("chats")
    .select("id, device_a, device_b, expires_at")
    .or(`device_a.eq.${me.id},device_b.eq.${me.id}`);

  const nowMs = Date.now();
  const existing = (existingChats ?? []).find(
    (c) =>
      (c.device_a === peer.id || c.device_b === peer.id) &&
      (!c.expires_at || new Date(c.expires_at).getTime() > nowMs),
  );
  if (existing) {
    return { status: "mutual" as const, chatId: existing.id };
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

  return { status: "mutual" as const, chatId: createdChat.id };
});
