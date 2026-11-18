import { z } from "zod";

const schema = z.object({ anonToken: z.string().min(16).max(128).optional() });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }

  await supabaseAdmin
    .from("pairing_codes")
    .delete()
    .eq("source_device", identity.deviceId)
    .lt("expires_at", new Date().toISOString());

  let code = makeShortId(6);
  for (let i = 0; i < 5; i++) {
    const { data: clash } = await supabaseAdmin
      .from("pairing_codes")
      .select("code")
      .eq("code", code)
      .maybeSingle();
    if (!clash) break;
    code = makeShortId(6);
  }

  const expiresAt = new Date(Date.now() + 10 * 60 * 1000).toISOString();
  const { error } = await supabaseAdmin.from("pairing_codes").insert({
    code,
    source_device: identity.deviceId,
    expires_at: expiresAt,
  });
  if (error) throw createError({ statusCode: 500, statusMessage: error.message });

  return { code, expiresAt };
});
