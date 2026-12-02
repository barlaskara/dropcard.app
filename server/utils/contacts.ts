import { supabaseAdmin } from "./supabase";
import { parseDevicePresence, serializeDevicePresence } from "./spaces";
import { cleanupChatArtifacts, isChatExpired } from "./cleanup";
import { isSafePostgrestValue } from "./server-utils";

export async function findContactChat(
  deviceX: string | null | undefined,
  deviceY: string | null | undefined,
  options?: { userX?: string | null; userY?: string | null },
): Promise<string | null> {
  const userX = options?.userX ?? null;
  const userY = options?.userY ?? null;

  const xFilters: string[] = [];
  if (isSafePostgrestValue(deviceX)) {
    xFilters.push(`device_a.eq.${deviceX}`, `device_b.eq.${deviceX}`);
  }
  if (isSafePostgrestValue(userX)) {
    xFilters.push(`participant_a_id.eq.${userX}`, `participant_b_id.eq.${userX}`);
  }
  if (!xFilters.length) return null;

  const { data } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, qr_code_id, device_a, device_b, participant_a_id, participant_b_id, anon_token_b, expires_at, last_activity_at, left_a_at, left_b_at, frozen_at",
    )
    .eq("kind", "contact")
    .is("left_a_at", null)
    .is("left_b_at", null)
    .is("frozen_at", null)
    .or(xFilters.join(","));

  const nowMs = Date.now();
  for (const c of data ?? []) {
    // Ensure caller side actually belongs to caller cleanly (respecting account-bound slots)
    const sideAMatchesX =
      c.participant_a_id != null
        ? Boolean(userX && c.participant_a_id === userX)
        : Boolean(deviceX && c.device_a === deviceX);
    const sideBMatchesX =
      c.participant_b_id != null
        ? Boolean(userX && c.participant_b_id === userX)
        : Boolean(deviceX && c.device_b === deviceX);

    if (!sideAMatchesX && !sideBMatchesX) continue;

    // Peer must occupy the opposite side
    const otherMatchesY =
      (sideAMatchesX &&
        ((Boolean(deviceY) && c.device_b === deviceY) ||
          (Boolean(userY) && c.participant_b_id === userY))) ||
      (sideBMatchesX &&
        ((Boolean(deviceY) && c.device_a === deviceY) ||
          (Boolean(userY) && c.participant_a_id === userY)));

    if (!otherMatchesY) continue;

    if (isChatExpired(c, nowMs)) {
      await cleanupChatArtifacts({
        chatId: c.id,
        qrCodeId: c.qr_code_id,
        wasPendingUnjoined:
          c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
        pruneExpiredDevices: false,
      }).catch(() => {});
      continue;
    }
    return c.id;
  }
  return null;
}

async function tokenForDevice(deviceId: string | null | undefined): Promise<string> {
  if (deviceId) {
    const { data } = await supabaseAdmin
      .from("devices")
      .select("legacy_anon_token")
      .eq("id", deviceId)
      .maybeSingle();
    if (data?.legacy_anon_token) return data.legacy_anon_token;
  }
  return crypto.randomUUID();
}

async function findDmOpeningNote(
  fromDeviceId: string | null | undefined,
  fromUserId: string | null | undefined,
  requestId: string,
): Promise<{ deviceId: string; note: string } | null> {
  const candidateDevices: Array<{ id: string; label: string | null }> = [];
  if (fromDeviceId) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("id, label")
      .eq("id", fromDeviceId)
      .maybeSingle();
    if (dev) candidateDevices.push(dev);
  }
  if (fromUserId) {
    const { data: userDevs } = await supabaseAdmin
      .from("devices")
      .select("id, label")
      .eq("user_id", fromUserId);
    for (const d of userDevs ?? []) {
      if (!candidateDevices.some((x) => x.id === d.id)) {
        candidateDevices.push(d);
      }
    }
  }

  for (const dev of candidateDevices) {
    if (!dev.label) continue;
    const meta = parseDevicePresence(dev.label);
    const entry = meta.dmNotes?.[requestId];
    if (!entry?.note) continue;
    return { deviceId: dev.id, note: entry.note };
  }
  return null;
}

async function clearDmOpeningNote(deviceId: string, requestId: string): Promise<void> {
  const { data: dev } = await supabaseAdmin
    .from("devices")
    .select("label")
    .eq("id", deviceId)
    .maybeSingle();
  if (!dev?.label) return;
  const meta = parseDevicePresence(dev.label);
  if (!meta.dmNotes?.[requestId]) return;
  const remainingNotes = { ...(meta.dmNotes ?? {}) };
  delete remainingNotes[requestId];
  await supabaseAdmin
    .from("devices")
    .update({ label: serializeDevicePresence({ ...meta, dmNotes: remainingNotes }) })
    .eq("id", deviceId);
}

export async function acceptRequest(
  requestId: string,
  options?: { accepterDeviceId?: string | null },
): Promise<string> {
  const nowIso = new Date().toISOString();
  const { data: req } = await supabaseAdmin
    .from("contact_requests")
    .update({ status: "accepted", updated_at: nowIso })
    .eq("id", requestId)
    .eq("status", "pending")
    .select("id, from_device, to_device, from_user, to_user")
    .maybeSingle();

  if (!req) {
    const { data: existingReq } = await supabaseAdmin
      .from("contact_requests")
      .select("id, status, chat_id")
      .eq("id", requestId)
      .maybeSingle();
    if (!existingReq) throw new Error("Request not found.");
    if (existingReq.status === "accepted" && existingReq.chat_id) {
      return existingReq.chat_id;
    }
    throw new Error("That request was already handled.");
  }

  const openingNoteEntry = await findDmOpeningNote(req.from_device, req.from_user, req.id);
  const existing = await findContactChat(req.from_device, req.to_device, {
    userX: req.from_user,
    userY: req.to_user,
  });

  const effectiveToDevice = options?.accepterDeviceId ?? req.to_device;

  let chatId = existing;
  if (!chatId) {
    const { data: chat, error } = await supabaseAdmin
      .from("chats")
      .insert({
        kind: "contact",
        keep_a: true,
        keep_b: true,
        expires_at: null,
        device_a: req.from_device,
        device_b: effectiveToDevice,
        participant_a_id: req.from_user,
        participant_b_id: req.to_user,
        anon_token_a: await tokenForDevice(req.from_device),
        anon_token_b: await tokenForDevice(effectiveToDevice),
        bound_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error || !chat) throw new Error(error?.message ?? "Could not open the contact chat.");
    chatId = chat.id;
  }

  await supabaseAdmin
    .from("contact_requests")
    .update({ chat_id: chatId, updated_at: new Date().toISOString() })
    .eq("id", req.id);

  if (openingNoteEntry) {
    const msgIso = new Date().toISOString();
    const { error: msgErr } = await supabaseAdmin.from("messages").insert({
      chat_id: chatId,
      sender_slot: "a",
      body: openingNoteEntry.note,
      created_at: msgIso,
    });
    if (!msgErr) {
      await supabaseAdmin
        .from("chats")
        .update({ last_activity_at: msgIso })
        .eq("id", chatId);
      await clearDmOpeningNote(openingNoteEntry.deviceId, req.id).catch(() => {});
    }
  }

  return chatId;
}
