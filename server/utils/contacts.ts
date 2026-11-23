import { supabaseAdmin } from "./supabase";
import { parseDevicePresence, serializeDevicePresence } from "./spaces";
import { cleanupChatArtifacts, isChatExpired } from "./cleanup";

export async function findContactChat(deviceX: string, deviceY: string): Promise<string | null> {
  const { data } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, qr_code_id, device_a, device_b, anon_token_b, participant_b_id, expires_at, last_activity_at",
    )
    .eq("kind", "contact")
    .or(`device_a.eq.${deviceX},device_b.eq.${deviceX}`);
  const nowMs = Date.now();
  for (const c of data ?? []) {
    if (c.device_a !== deviceY && c.device_b !== deviceY) continue;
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

async function tokenForDevice(deviceId: string): Promise<string> {
  const { data } = await supabaseAdmin
    .from("devices")
    .select("legacy_anon_token")
    .eq("id", deviceId)
    .maybeSingle();
  return data?.legacy_anon_token ?? `device:${deviceId}`;
}

async function popDmOpeningNote(fromDeviceId: string, requestId: string): Promise<string | null> {
  const { data: dev } = await supabaseAdmin
    .from("devices")
    .select("label")
    .eq("id", fromDeviceId)
    .maybeSingle();
  if (!dev?.label) return null;
  const meta = parseDevicePresence(dev.label);
  const entry = meta.dmNotes?.[requestId];
  if (!entry?.note) return null;

  const remainingNotes = { ...(meta.dmNotes ?? {}) };
  delete remainingNotes[requestId];
  await supabaseAdmin
    .from("devices")
    .update({ label: serializeDevicePresence({ ...meta, dmNotes: remainingNotes }) })
    .eq("id", fromDeviceId);

  return entry.note;
}

export async function acceptRequest(requestId: string): Promise<string> {
  const { data: req } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, to_device, from_user, to_user, status")
    .eq("id", requestId)
    .maybeSingle();
  if (!req) throw new Error("Request not found.");

  const openingNote = await popDmOpeningNote(req.from_device, req.id);
  const existing = await findContactChat(req.from_device, req.to_device);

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
        device_b: req.to_device,
        participant_a_id: req.from_user,
        participant_b_id: req.to_user,
        anon_token_a: await tokenForDevice(req.from_device),
        anon_token_b: await tokenForDevice(req.to_device),
        bound_at: new Date().toISOString(),
      })
      .select("id")
      .single();
    if (error || !chat) throw new Error(error?.message ?? "Could not open the contact chat.");
    chatId = chat.id;
  }

  await supabaseAdmin
    .from("contact_requests")
    .update({ status: "accepted", chat_id: chatId, updated_at: new Date().toISOString() })
    .eq("id", req.id);

  if (openingNote) {
    const nowIso = new Date().toISOString();
    await supabaseAdmin.from("messages").insert({
      chat_id: chatId,
      sender_slot: "a",
      body: openingNote,
      created_at: nowIso,
    });
    await supabaseAdmin
      .from("chats")
      .update({ last_activity_at: nowIso })
      .eq("id", chatId);
  }

  return chatId;
}
