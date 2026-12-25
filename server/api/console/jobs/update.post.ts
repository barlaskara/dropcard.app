import {
  consoleJobUpdateInputSchema,
  type ConsoleJobUpdateOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleJobUpdateOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:jobs:update", 30, 60_000);
  const input = await readValidatedBodySafe(event, consoleJobUpdateInputSchema, {
    fallbackMessage: "Invalid job configuration update.",
  });
  try {
    return await getBackendServices().scheduledJobs.updateJob(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
