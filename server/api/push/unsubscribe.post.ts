import { pushUnsubscribeInputSchema } from "@dropnote/contracts";
import { getDbPool } from "../../utils/db";
import { isSafeIdentifierValue } from "../../utils/server-utils";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "push:unsubscribe", 30, 60_000);
  const data = await readValidatedBodySafe(event, pushUnsubscribeInputSchema);
  const identity = await resolveIdentity(event, data.anonToken);
  const clauses: string[] = [];
  const params: unknown[] = [data.endpoint];

  if (isSafeIdentifierValue(identity.deviceId)) {
    params.push(identity.deviceId);
    clauses.push(`device_id = $${params.length}::uuid`);
  }
  if (isSafeIdentifierValue(identity.userId)) {
    params.push(identity.userId);
    clauses.push(`user_id = $${params.length}::uuid`);
  }
  if (clauses.length === 0) {
    throw createError({ statusCode: 403, statusMessage: "Device identity required." });
  }

  await getDbPool().query(
    `DELETE FROM public.push_subscriptions WHERE endpoint = $1 AND (${clauses.join(" OR ")})`,
    params,
  );
  return { ok: true as const };
});
