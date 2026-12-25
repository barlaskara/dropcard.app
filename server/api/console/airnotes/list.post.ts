import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:airnotes:list", 60, 60_000);
  try {
    return await getBackendServices().adminConsole.listPublicAirNotes();
  } catch (err) {
    handleDomainError(err, event);
  }
});
