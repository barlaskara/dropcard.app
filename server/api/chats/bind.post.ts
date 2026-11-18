import { z } from "zod";

const schema = z.object({
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const raw = (await readBody(event).catch(() => ({}))) ?? {};
  const data = schema.parse(raw);
  const userId = auth.userId;
  const identity = await resolveIdentity(event, data.anonToken);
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
