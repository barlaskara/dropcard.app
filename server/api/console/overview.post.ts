import { getBackendServices, handleDomainError } from "../../utils/container";
import { requireConsoleAuth } from "../../utils/plane-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:overview", 40, 60_000);
  try {
    return await getBackendServices().adminConsole.getOverview();
  } catch (err) {
    handleDomainError(err, event);
  }
});
