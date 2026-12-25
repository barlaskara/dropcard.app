import {
  consoleJobRunInputSchema,
  type ConsoleJobRunOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleJobRunOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:jobs:run", 15, 60_000);
  const input = await readValidatedBodySafe(event, consoleJobRunInputSchema, {
    fallbackMessage: "Invalid job trigger request.",
  });
  try {
    return await getBackendServices().scheduledJobs.runJob(input.jobKey, {
      dryRun: input.dryRun,
      triggeredBy: admin,
    });
  } catch (err) {
    handleDomainError(err, event);
  }
});
