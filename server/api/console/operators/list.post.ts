import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:operators:list", 40, 60_000);
  try {
    return await getBackendServices().adminConsole.listOperators();
  } catch (err) {
    handleDomainError(err, event);
  }
});
