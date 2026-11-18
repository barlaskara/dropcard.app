import { z } from "zod";

const schema = z.object({
  code: z.string().min(4).max(16),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }

  const code = data.code.trim().toLowerCase();
  const { data: row } = await supabaseAdmin
    .from("pairing_codes")
    .select("code, source_device, claimed_at, expires_at")
    .eq("code", code)
    .maybeSingle();

  if (!row) throw createError({ statusCode: 404, statusMessage: "That pairing code doesn't exist." });
  if (row.claimed_at) throw createError({ statusCode: 409, statusMessage: "That pairing code was already used." });
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from("pairing_codes").delete().eq("code", code);
    throw createError({ statusCode: 410, statusMessage: "That pairing code expired. Generate a new one." });
  }
  if (row.source_device === identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "That's this device's own pairing code." });
  }

  const { data: source } = await supabaseAdmin
    .from("devices")
    .select("id, user_id, legacy_anon_token, revoked_at")
    .eq("id", row.source_device)
    .maybeSingle();
  if (!source || source.revoked_at || !source.legacy_anon_token) {
    throw createError({ statusCode: 404, statusMessage: "The other device is no longer available." });
  }

  const { error: updateError } = await supabaseAdmin
    .from("devices")
    .update({
      legacy_anon_token: source.legacy_anon_token,
      user_id: source.user_id,
    })
    .eq("id", identity.deviceId);
  if (updateError) throw createError({ statusCode: 500, statusMessage: updateError.message });

  await supabaseAdmin
    .from("pairing_codes")
    .update({ claimed_at: new Date().toISOString(), claimed_by_device: identity.deviceId })
    .eq("code", code);

  await supabaseAdmin
    .from("pairing_codes")
    .delete()
    .eq("source_device", row.source_device)
    .neq("code", code);

  return { paired: true as const };
});
