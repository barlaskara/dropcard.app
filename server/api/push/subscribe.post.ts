import { z } from "zod";

const schema = z.object({
  endpoint: z.string().url().max(2048),
  p256dh: z.string().min(8).max(512),
  auth: z.string().min(4).max(256),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event, data.anonToken);

  const { error } = await supabaseAdmin.from("push_subscriptions").upsert(
    {
      endpoint: data.endpoint,
      p256dh: data.p256dh,
      auth: data.auth,
      device_id: identity.deviceId ?? null,
      user_id: identity.userId ?? null,
    },
    { onConflict: "endpoint" },
  );

  if (error) throw createError({ statusCode: 500, statusMessage: error.message });
  return { ok: true as const };
});
