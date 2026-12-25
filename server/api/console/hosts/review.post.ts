import { createError } from "h3";
import { consoleHostReviewInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const admin = await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:hosts:review", 30, 60_000);
  const data = await readValidatedBodySafe(event, consoleHostReviewInputSchema);
  if (data.action === "suspend" && admin.role !== "super_admin") {
    throw createError({
      statusCode: 403,
      statusMessage: "Super-admin privileges required.",
    });
  }
  try {
    return await getBackendServices().adminConsole.reviewHost(admin, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
