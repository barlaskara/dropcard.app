import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";

const anonTokenSchema = z.string().min(16).max(128).optional();

// ============================================================================
// MY PERMANENT CONTACT CODE — created lazily, never expires
// ============================================================================
export const getMyContactCode = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { makeShortId, FAR_FUTURE } = await import("./server-utils");
    const identity = await requireIdentity(data.anonToken);
    if (!identity.deviceId) throw new Error("This device isn't set up yet.");

    const { data: existing } = await supabaseAdmin
      .from("qr_codes")
      .select("id, short_id")
      .eq("kind", "contact")
      .eq("owner_device_id", identity.deviceId)
      .maybeSingle();
    if (existing) return { shortId: existing.short_id };

    let shortId = makeShortId(7);
    for (let i = 0; i < 5; i++) {
      const { data: clash } = await supabaseAdmin
        .from("qr_codes")
        .select("id")
        .eq("short_id", shortId)
        .maybeSingle();
      if (!clash) break;
      shortId = makeShortId(7);
    }

    const { data: row, error } = await supabaseAdmin
      .from("qr_codes")
      .insert({
        short_id: shortId,
        kind: "contact",
        message: "Personal contact code",
        claim_limit: 50,
        owner_device_id: identity.deviceId,
        owner_anon_token: identity.anonToken,
        owner_id: identity.userId,
        expires_at: FAR_FUTURE,
      })
      .select("short_id")
      .single();
    if (error || !row) throw new Error(error?.message ?? "Could not create your code.");
    return { shortId: row.short_id };
  });

// ============================================================================
// WHAT KIND OF CODE IS THIS?
// ============================================================================
export const resolveScannedCode = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; anonToken?: string }) =>
    z.object({ shortId: z.string().min(3).max(16), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const identity = await resolveIdentity(data.anonToken);

    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token, owner_id, expires_at, locked")
      .eq("short_id", data.shortId)
      .maybeSingle();
    if (!qr) throw new Error("That code doesn't exist any more.");

    const kind = (qr.kind ?? "note") as "note" | "contact";
    if (kind === "note") {
      if (qr.expires_at && new Date(qr.expires_at).getTime() < Date.now()) {
        const { cleanupQrNote } = await import("./cleanup.server");
        await cleanupQrNote(qr.id);
        throw new Error("That code doesn't exist any more.");
      }
      const mine =
        (!!identity.deviceId && qr.owner_device_id === identity.deviceId) ||
        (!!identity.anonToken && qr.owner_anon_token === identity.anonToken) ||
        (!!identity.userId && qr.owner_id === identity.userId);
      return {
        kind,
        message: qr.message,
        label: qr.label ?? null,
        doodleHex: qr.doodle_hex ?? null,
        expiresAt: qr.expires_at ?? null,
        mine,
        displayName: null,
      };
    }

    const mine = !!identity.deviceId && qr.owner_device_id === identity.deviceId;
    let displayName: string | null = null;
    if (qr.owner_id) {
      const { data: p } = await supabaseAdmin
        .from("profiles")
        .select("first_name")
        .eq("id", qr.owner_id)
        .maybeSingle();
      displayName = p?.first_name ?? null;
    }
    return {
      kind,
      message: null,
      label: null,
      doodleHex: null,
      expiresAt: null,
      mine,
      displayName,
    };
  });

// ============================================================================
// SEND A CONNECT REQUEST BY SCANNING SOMEONE'S PERSONAL CODE
// ============================================================================
export const requestContact = createServerFn({ method: "POST" })
  .inputValidator((d: { shortId: string; anonToken?: string }) =>
    z.object({ shortId: z.string().min(3).max(16), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { findContactChat } = await import("./contacts.server");
    const identity = await requireIdentity(data.anonToken);
    if (!identity.deviceId) throw new Error("This device isn't set up yet.");

    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("id, kind, owner_device_id, owner_id")
      .eq("short_id", data.shortId)
      .eq("kind", "contact")
      .maybeSingle();
    if (!qr?.owner_device_id) throw new Error("That personal code is no longer active.");
    if (qr.owner_device_id === identity.deviceId) throw new Error("That's your own code.");

    const existingChat = await findContactChat(identity.deviceId, qr.owner_device_id);
    if (existingChat) return { status: "connected" as const, chatId: existingChat };

    // Their pending request to us? Accept it straight away.
    const { data: reverse } = await supabaseAdmin
      .from("contact_requests")
      .select("id")
      .eq("from_device", qr.owner_device_id)
      .eq("to_device", identity.deviceId)
      .eq("status", "pending")
      .maybeSingle();
    if (reverse) {
      const { acceptRequest } = await import("./contacts.server");
      const chatId = await acceptRequest(reverse.id);
      return { status: "connected" as const, chatId };
    }

    const { data: minePending } = await supabaseAdmin
      .from("contact_requests")
      .select("id")
      .eq("from_device", identity.deviceId)
      .eq("to_device", qr.owner_device_id)
      .eq("status", "pending")
      .maybeSingle();
    if (minePending) return { status: "pending" as const, chatId: null };

    const { error } = await supabaseAdmin.from("contact_requests").insert({
      from_device: identity.deviceId,
      to_device: qr.owner_device_id,
      from_user: identity.userId,
      to_user: qr.owner_id,
    });
    if (error) throw new Error(error.message);

    const { notifyDevicesPush } = await import("./push.server");
    void notifyDevicesPush({
      deviceIds: [qr.owner_device_id],
      userIds: [qr.owner_id],
      payload: {
        title: "New contact request",
        body: "Someone scanned your personal QR and wants to connect.",
        url: "/chats",
        tag: `contact-req-${identity.deviceId}`,
      },
    }).catch(() => {});

    return { status: "pending" as const, chatId: null };
  });

// ============================================================================
// INCOMING REQUESTS
// ============================================================================
export const listContactRequests = createServerFn({ method: "POST" })
  .inputValidator((d: { anonToken?: string }) =>
    z.object({ anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { resolveIdentity } = await import("./identity.server");
    const identity = await resolveIdentity(data.anonToken);
    if (!identity.deviceId) return { requests: [] };

    const { data: rows } = await supabaseAdmin
      .from("contact_requests")
      .select("id, from_user, created_at")
      .eq("to_device", identity.deviceId)
      .eq("status", "pending")
      .order("created_at", { ascending: false });

    const list = rows ?? [];
    const names = new Map<string, string | null>();
    const userIds = list.map((r) => r.from_user).filter((v): v is string => !!v);
    if (userIds.length) {
      const { data: profiles } = await supabaseAdmin
        .from("profiles")
        .select("id, first_name")
        .in("id", userIds);
      for (const p of profiles ?? []) names.set(p.id, p.first_name);
    }

    return {
      requests: list.map((r) => ({
        id: r.id,
        created_at: r.created_at,
        display_name: r.from_user ? (names.get(r.from_user) ?? null) : null,
      })),
    };
  });

// ============================================================================
// ACCEPT / IGNORE A REQUEST
// ============================================================================
export const respondToContactRequest = createServerFn({ method: "POST" })
  .inputValidator((d: { requestId: string; accept: boolean; anonToken?: string }) =>
    z
      .object({
        requestId: z.string().uuid(),
        accept: z.boolean(),
        anonToken: anonTokenSchema,
      })
      .parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { acceptRequest } = await import("./contacts.server");
    const identity = await requireIdentity(data.anonToken);

    const { data: req } = await supabaseAdmin
      .from("contact_requests")
      .select("id, from_device, from_user, to_device, status")
      .eq("id", data.requestId)
      .maybeSingle();
    if (!req || req.to_device !== identity.deviceId) throw new Error("Request not found.");
    if (req.status !== "pending") throw new Error("That request was already handled.");

    if (!data.accept) {
      await supabaseAdmin
        .from("contact_requests")
        .update({ status: "ignored" })
        .eq("id", req.id);
      return { status: "ignored" as const, chatId: null };
    }

    const chatId = await acceptRequest(req.id);

    const { notifyDevicesPush } = await import("./push.server");
    void notifyDevicesPush({
      deviceIds: [req.from_device],
      userIds: [req.from_user],
      payload: {
        title: "Contact request accepted",
        body: "You're now connected — tap to start chatting.",
        url: `/chat/${chatId}`,
        tag: `chat-${chatId}`,
      },
    }).catch(() => {});

    return { status: "connected" as const, chatId };
  });

// ============================================================================
// KEEP A TEMPORARY CHAT — promotes to a contact once both sides agree
// ============================================================================
export const keepConnection = createServerFn({ method: "POST" })
  .inputValidator((d: { chatId: string; keep: boolean; anonToken?: string }) =>
    z
      .object({ chatId: z.string().uuid(), keep: z.boolean(), anonToken: anonTokenSchema })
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
        "id, kind, keep_a, keep_b, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id",
      )
      .eq("id", data.chatId)
      .maybeSingle();
    if (!chat) throw new Error("Chat not found.");

    const slot = slotFor(chat, identity);
    if (!slot) throw new Error("You don't have access to this chat.");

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
    if (error) throw new Error(error.message);

    return {
      my_keep: data.keep,
      their_keep: slot === "a" ? keepB : keepA,
      kind: (promote ? "contact" : (chat.kind ?? "note")) as "note" | "contact",
    };
  });

// ============================================================================
// REMOVE A CONNECTION — delete the chat (and its messages) for both sides
// ============================================================================
export const removeConnection = createServerFn({ method: "POST" })
  .inputValidator((d: { chatId: string; anonToken?: string }) =>
    z.object({ chatId: z.string().uuid(), anonToken: anonTokenSchema }).parse(d),
  )
  .handler(async ({ data }) => {
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
    const { requireIdentity } = await import("./identity.server");
    const { slotFor } = await import("./server-utils");
    const { cleanupChatArtifacts } = await import("./cleanup.server");
    const identity = await requireIdentity(data.anonToken);

    const { data: chat } = await supabaseAdmin
      .from("chats")
      .select(
        "id, qr_code_id, device_a, device_b, anon_token_a, anon_token_b, participant_a_id, participant_b_id",
      )
      .eq("id", data.chatId)
      .maybeSingle();
    if (!chat) return { ok: true };

    const slot = slotFor(chat, identity);
    if (!slot) throw new Error("You don't have access to this chat.");

    await cleanupChatArtifacts({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: chat.anon_token_b == null,
    });
    return { ok: true };
  });
