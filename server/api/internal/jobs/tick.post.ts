import { timingSafeEqual } from "node:crypto";
import process from "node:process";
import { createError, getHeader } from "h3";
import { extractBearerToken } from "@dropnote/backend";
import { getBackendServices, handleDomainError } from "../../../utils/container";

function isValidCronSecret(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided, "utf8");
  const b = Buffer.from(expected, "utf8");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export default defineEventHandler(async (event) => {
  const expectedSecret = (process.env.CRON_SECRET || "").trim();
  if (!expectedSecret) {
    throw createError({
      statusCode: 503,
      statusMessage: "CRON_SECRET is not configured.",
    });
  }

  const provided = extractBearerToken(getHeader(event, "authorization"));
  if (!isValidCronSecret(provided, expectedSecret)) {
    throw createError({
      statusCode: 401,
      statusMessage: "Unauthorized.",
    });
  }

  try {
    return await getBackendServices().scheduledJobs.tickDueJobs();
  } catch (err) {
    handleDomainError(err, event);
  }
});
