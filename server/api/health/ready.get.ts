import process from "node:process";
import { getDbPool, hasConfiguredDatabase } from "../../utils/db";

const READINESS_TIMEOUT_MS = 3_000;

export default defineEventHandler(async (event) => {
  setResponseHeader(event, "Cache-Control", "no-store");

  if (!hasConfiguredDatabase()) {
    if (process.env.NODE_ENV === "production") {
      throw createError({
        statusCode: 503,
        statusMessage: "Database is not configured.",
      });
    }
    return { ok: true, db: "unconfigured" as const };
  }

  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      getDbPool().query(`SELECT 1`),
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("Readiness probe timed out.")), READINESS_TIMEOUT_MS);
      }),
    ]);
    return { ok: true, db: "ok" as const };
  } catch {
    throw createError({
      statusCode: 503,
      statusMessage: "Database unavailable.",
    });
  } finally {
    if (timer) clearTimeout(timer);
  }
});
