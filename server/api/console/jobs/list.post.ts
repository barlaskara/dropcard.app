import type { ConsoleJobsListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event): Promise<ConsoleJobsListOutput> => {
  await requireConsoleAuth(event);
  try {
    return await getBackendServices().scheduledJobs.listJobs();
  } catch (err) {
    handleDomainError(err, event);
  }
});
