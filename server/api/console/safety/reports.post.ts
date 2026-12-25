import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:safety:reports", 60, 60_000);
  try {
    return await getBackendServices().adminConsole.listAbuseReports();
  } catch (err) {
    handleDomainError(err, event);
  }
});
