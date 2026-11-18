import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

const anonTokenSchema = z.string().min(16).max(128).optional();
const ANON_PREVIEW_LIMIT = 4;

// ============================================================================
// FETCH A CHAT
// ============================================================================
export const getChat = createServerFn({ method: "POST" })
  .inputValidator((d: { chatId: string; anonToken?: string }) =>
    z.object({ chatId: z.string().uuid(), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { slotFor } = await import("./server-utils");
    const identity = await requireIdentity(data.anonToken);
    const anonToken = identity.anonToken;

    const { data: chat } = await supabaseAdmin
      .from("chats")
      .select(
        "*, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
      )
      .eq("id", data.chatId)
      .maybeSingle();

    if (!chat) throw new Error("Chat not found or expired.");
    if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
      const { cleanupChatArtifacts } = await import("./cleanup.server");
      await cleanupChatArtifacts({
        chatId: chat.id,
        qrCodeId: chat.qr_code_id,
        wasPendingUnjoined: chat.anon_token_b == null,
      });
      throw new Error("Chat expired.");
    }

    let role = slotFor(chat, identity);
    if (!role && chat.anon_token_b == null) {
      const { error } = await supabaseAdmin
        .from("chats")
        .update({ anon_token_b: anonToken, device_b: identity.deviceId, participant_b_id: identity.userId })
        .eq("id", chat.id);
      if (!error) role = "b";
    }
    if (!role) throw new Error("You don't have access to this chat.");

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
      !openerText ||
      dbMessages.some((m) => m.sender_slot === "a" && m.body.trim() === openerText);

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

// ============================================================================
// SEND A MESSAGE
// ============================================================================
export const sendChatMessage = createServerFn({ method: "POST" })
  .inputValidator((d: { chatId: string; anonToken?: string; body: string }) =>
    z
      .object({
        chatId: z.string().uuid(),
        anonToken: anonTokenSchema,
        body: z.string().trim().min(1).max(500),
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { slotFor } = await import("./server-utils");
    const identity = await requireIdentity(data.anonToken);

    const { data: chat } = await supabaseAdmin
      .from("chats")
      .select(
        "id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, expires_at",
      )
      .eq("id", data.chatId)
      .maybeSingle();

    if (!chat) throw new Error("Chat not found.");
    if (chat.expires_at && new Date(chat.expires_at).getTime() < Date.now()) {
      const { cleanupChatArtifacts } = await import("./cleanup.server");
      await cleanupChatArtifacts({ chatId: chat.id });
      throw new Error("Chat expired.");
    }

    const slot = slotFor(chat, identity);
    if (!slot) throw new Error("You don't have access to this chat.");

    const { data: inserted, error } = await supabaseAdmin
      .from("messages")
      .insert({ chat_id: chat.id, sender_slot: slot, body: data.body })
      .select("id, sender_slot, body, created_at")
      .single();
    if (error || !inserted) throw new Error(error?.message ?? "Could not send message.");

    await supabaseAdmin
      .from("chats")
      .update({ last_activity_at: new Date().toISOString() })
      .eq("id", chat.id);

    const targetDeviceId = slot === "a" ? chat.device_b : chat.device_a;
    const targetUserId = slot === "a" ? chat.participant_b_id : chat.participant_a_id;
    if (targetDeviceId || targetUserId) {
      const { notifyDevicesPush } = await import("./push.server");
      void notifyDevicesPush({
        deviceIds: [targetDeviceId],
        userIds: [targetUserId],
        payload: {
          title: "New message on Matchbox",
          body: data.body,
          url: `/chat/${chat.id}`,
          tag: `chat-${chat.id}`,
        },
      }).catch(() => {});
    }

    return {
      ok: true as const,
      paywall: false as const,
      message: {
        id: inserted.id,
        sender_slot: inserted.sender_slot,
        body: inserted.body,
        created_at: inserted.created_at,
      },
    };
  });

// ============================================================================
// BIND ANONYMOUS CHATS TO AN AUTHENTICATED ACCOUNT
// ============================================================================
export const bindAnonToAccount = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data, context }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const userId = context.userId;
    const identity = await resolveIdentity(data.anonToken);
    const anonToken = identity.anonToken;

    if (identity.deviceId) {
      await supabaseAdmin
        .from("devices")
        .update({ user_id: userId })
        .eq("id", identity.deviceId)
        .is("user_id", null);
    }

    if (!anonToken) return { ok: true };

    const { data: chatsA } = await supabaseAdmin
      .from("chats")
      .select("id, anon_token_b, bound_at")
      .eq("anon_token_a", anonToken);
    for (const c of chatsA ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_a_id: userId,
          bound_at: c.anon_token_b != null ? new Date().toISOString() : c.bound_at,
        })
        .eq("id", c.id);
    }

    const { data: chatsB } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id")
      .eq("anon_token_b", anonToken);
    for (const c of chatsB ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_b_id: userId,
          bound_at: c.participant_a_id != null ? new Date().toISOString() : null,
        })
        .eq("id", c.id);
    }

    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("owner_anon_token", anonToken)
      .is("owner_id", null);
    if (identity.deviceId) {
      await supabaseAdmin
        .from("qr_codes")
        .update({ owner_id: userId })
        .eq("owner_device_id", identity.deviceId)
        .is("owner_id", null);
    }

    return { ok: true };
  });

// ============================================================================
// LIST MY CHATS (device-owned, no account required)
// ============================================================================
export const listMyChats = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const { chatParticipantOrFilters, slotFor } = await import("./server-utils");
    const { maybeRunScheduledCleanup } = await import("./cleanup.server");
    void maybeRunScheduledCleanup().catch(() => {});
    const identity = await resolveIdentity(data.anonToken);
    const ors = chatParticipantOrFilters(identity);
    if (!ors.length) return { chats: [] };

    const { data: rows } = await supabaseAdmin
      .from("chats")
      .select(
        "id, kind, keep_a, keep_b, last_activity_at, expires_at, created_at, bound_at, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id, qr_codes(message, short_id, label, claim_limit, claims_used, doodle_hex, lat, lng, radius_m, location_label)",
      )
      .or(ors.join(","))
      .or(`expires_at.is.null,expires_at.gt.${new Date().toISOString()}`)
      .order("created_at", { ascending: false });

    const list = rows ?? [];
    if (!list.length) return { chats: [] };

    const { data: msgs } = await supabaseAdmin
      .from("messages")
      .select("chat_id, body, created_at, sender_slot")
      .in(
        "chat_id",
        list.map((c) => c.id),
      )
      .order("created_at", { ascending: false });

    const last = new Map<string, { body: string; created_at: string; sender_slot: string }>();
    const counts = new Map<string, number>();
    for (const m of msgs ?? []) {
      if (!last.has(m.chat_id)) last.set(m.chat_id, m);
      counts.set(m.chat_id, (counts.get(m.chat_id) ?? 0) + 1);
    }

    const chats = list.map((c) => {
      const mine = slotFor(c, identity) ?? "b";
      const l = last.get(c.id);
      const qr = c.qr_codes as {
        message?: string;
        short_id?: string;
        label?: string;
        claim_limit?: number;
        claims_used?: number;
        doodle_hex?: string | null;
        radius_m?: number | null;
        location_label?: string | null;
      } | null;
      const waitingForJoin =
        (c.kind ?? "note") === "note" &&
        c.anon_token_b == null &&
        c.device_b == null &&
        c.participant_b_id == null;

      return {
        id: c.id,
        kind: (c.kind ?? "note") as "note" | "contact",
        waiting_for_join: waitingForJoin,
        my_keep: mine === "a" ? !!c.keep_a : !!c.keep_b,
        their_keep: mine === "a" ? !!c.keep_b : !!c.keep_a,
        last_activity_at: c.last_activity_at,
        expires_at: c.expires_at,
        bound: c.bound_at != null,
        opener: qr?.message ?? null,
        short_id: qr?.short_id ?? null,
        label: qr?.label ?? null,
        doodle_hex: qr?.doodle_hex ?? null,
        radius_m: qr?.radius_m ?? null,
        location_label: qr?.location_label ?? null,
        claim_limit: qr?.claim_limit ?? null,
        claims_used: qr?.claims_used ?? null,
        role: mine,
        message_count: counts.get(c.id) ?? 0,
        last_body: l?.body ?? null,
        last_at: l?.created_at ?? c.created_at,
        last_from_me: l ? l.sender_slot === mine : false,
        peer_name: null as string | null,
      };
    });

    chats.sort((a, b) => +new Date(b.last_at) - +new Date(a.last_at));
    return { chats };
  });
