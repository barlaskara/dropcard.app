import { z } from "zod";

const schema = z.object({ anonToken: z.string().min(16).max(128).optional() });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const identity = await requireIdentity(event, data.anonToken);
  if (!identity.deviceId) {
    throw createError({ statusCode: 400, statusMessage: "This device isn't set up yet." });
  }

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
  if (error || !row) {
    throw createError({ statusCode: 500, statusMessage: error?.message ?? "Could not create your code." });
  }
  return { shortId: row.short_id };
});
