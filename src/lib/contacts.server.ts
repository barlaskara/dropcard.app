/**
 * Server-only helpers for the contact layer (permanent connections).
 */

/** Existing permanent chat between two devices, if any. */
export async function findContactChat(deviceX: string, deviceY: string): Promise<string | null> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("chats")
    .select("id, device_a, device_b")
    .eq("kind", "contact")
    .or(`device_a.eq.${deviceX},device_b.eq.${deviceX}`);
  const hit = (data ?? []).find(
    (c) => c.device_a === deviceY || c.device_b === deviceY,
  );
  return hit?.id ?? null;
}

async function tokenForDevice(deviceId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");
  const { data } = await supabaseAdmin
    .from("devices")
    .select("legacy_anon_token")
    .eq("id", deviceId)
    .maybeSingle();
  return data?.legacy_anon_token ?? `device:${deviceId}`;
}

/** Marks a pending request accepted and returns the permanent chat id. */
export async function acceptRequest(requestId: string): Promise<string> {
  const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

  const { data: req } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device, to_device, from_user, to_user, status")
    .eq("id", requestId)
    .maybeSingle();
  if (!req) throw new Error("Request not found.");

  const existing = await findContactChat(req.from_device, req.to_device);
  if (existing) {
    await supabaseAdmin
      .from("contact_requests")
      .update({ status: "accepted", chat_id: existing })
      .eq("id", req.id);
    return existing;
  }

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

  await supabaseAdmin
    .from("contact_requests")
    .update({ status: "accepted", chat_id: chat.id })
    .eq("id", req.id);

  return chat.id;
}
