import type { ConsoleJobsListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleJobsListOutput> => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:jobs:list", 60, 60_000);
  try {
    return await getBackendServices().scheduledJobs.listJobs();
  } catch (err) {
    handleDomainError(err, event);
  }
});
