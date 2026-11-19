import { z } from "zod";

const schema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const userId = auth.userId;
  const identity = await resolveIdentity(event, data.anonToken);
  const anonToken = identity.anonToken;
  const deviceId = identity.deviceId;

  // 1. Link this anonymous device to the signed-in user (never steal another user's device)
  if (deviceId) {
    await supabaseAdmin
      .from("devices")
      .update({ user_id: userId })
      .eq("id", deviceId)
      .is("user_id", null);
  }

  // 2. Bind unclaimed anonymous chats (by anon token OR device ID) to this account
  const aFilters: string[] = [];
  const bFilters: string[] = [];
  if (isSafePostgrestValue(anonToken)) {
    aFilters.push(`anon_token_a.eq.${anonToken}`);
    bFilters.push(`anon_token_b.eq.${anonToken}`);
  }
  if (isSafePostgrestValue(deviceId)) {
    aFilters.push(`device_a.eq.${deviceId}`);
    bFilters.push(`device_b.eq.${deviceId}`);
  }

  if (aFilters.length) {
    const { data: chatsA } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id, participant_b_id, bound_at")
      .or(aFilters.join(","))
      .is("participant_a_id", null);
    for (const c of chatsA ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_a_id: userId,
          bound_at: c.participant_b_id != null ? new Date().toISOString() : c.bound_at,
        })
        .eq("id", c.id)
        .is("participant_a_id", null);
    }
  }

  if (bFilters.length) {
    const { data: chatsB } = await supabaseAdmin
      .from("chats")
      .select("id, participant_a_id, participant_b_id")
      .or(bFilters.join(","))
      .is("participant_b_id", null);
    for (const c of chatsB ?? []) {
      await supabaseAdmin
        .from("chats")
        .update({
          participant_b_id: userId,
          bound_at: c.participant_a_id != null ? new Date().toISOString() : null,
        })
        .eq("id", c.id)
        .is("participant_b_id", null);
    }
  }

  // 3. Bind unclaimed sparks & contact QR codes created on this device
  if (anonToken) {
    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("owner_anon_token", anonToken)
      .is("owner_id", null);
  }
  if (deviceId) {
    await supabaseAdmin
      .from("qr_codes")
      .update({ owner_id: userId })
      .eq("owner_device_id", deviceId)
      .is("owner_id", null);

    // 4. Bind any pending contact requests involving this device
    await supabaseAdmin
      .from("contact_requests")
      .update({ from_user: userId })
      .eq("from_device", deviceId)
      .is("from_user", null);
    await supabaseAdmin
      .from("contact_requests")
      .update({ to_user: userId })
      .eq("to_device", deviceId)
      .is("to_user", null);
  }

  return { ok: true, deviceId };
});
