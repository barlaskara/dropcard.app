import { consoleSpacesListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:spaces:list", 60, 60_000);
  const data = await readValidatedBodySafe(event, consoleSpacesListInputSchema);
  try {
    return await getBackendServices().adminConsole.listSpaces(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
