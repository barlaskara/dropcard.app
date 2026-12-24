import process from "node:process";
import { createError, getQuery, readBody } from "h3";
import { verifyUnsubscribeToken } from "@dropnote/backend";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "email:unsubscribe:post", 30, 60_000);

  const query = getQuery(event);
  let token = typeof query.token === "string" ? query.token.trim() : "";
  if (!token) {
    const body = (await readBody(event).catch(() => null)) as
      | { token?: unknown }
      | null;
    if (body && typeof body.token === "string") {
      token = body.token.trim();
    }
  }

  const secret =
    process.env.EMAIL_HMAC_PEPPER ||
    process.env.BETTER_AUTH_SECRET ||
    process.env.AUTH_SECRET ||
    "dropnote-dev-unsub-secret";

  const userId = verifyUnsubscribeToken(token, secret);
  if (!userId) {
    throw createError({
      statusCode: 400,
      statusMessage: "Invalid unsubscribe token.",
    });
  }
  if (!hasConfiguredDatabase()) {
    throw createError({
      statusCode: 503,
      statusMessage: "Service temporarily unavailable.",
    });
  }

  await getDbPool().query(
    `UPDATE public.users SET email_reminders_enabled = false WHERE id = $1::uuid`,
    [userId],
  );

  return { ok: true };
});
