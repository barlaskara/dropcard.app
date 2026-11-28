import { pushUnsubscribeInputSchema } from "@dropnote/contracts";

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "push:unsubscribe", 30, 60_000);
  const data = await readValidatedBodySafe(event, pushUnsubscribeInputSchema);
  const identity = await resolveIdentity(event, data.anonToken);
  const orClauses: string[] = [];
  if (isSafePostgrestValue(identity.deviceId)) {
    orClauses.push(`device_id.eq.${identity.deviceId}`);
  }
  if (isSafePostgrestValue(identity.userId)) {
    orClauses.push(`user_id.eq.${identity.userId}`);
  }
  if (orClauses.length === 0) {
    throw createError({ statusCode: 403, statusMessage: "Device identity required." });
  }
  await supabaseAdmin
    .from("push_subscriptions")
    .delete()
    .eq("endpoint", data.endpoint)
    .or(orClauses.join(","));
  return { ok: true as const };
});
