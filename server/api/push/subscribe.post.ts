import { pushSubscribeInputSchema } from "@dropnote/contracts";

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, pushSubscribeInputSchema);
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

  if (error) {
    throw createError({ statusCode: 500, statusMessage: "Could not save push subscription." });
  }
  return { ok: true as const };
});
