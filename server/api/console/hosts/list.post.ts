import { consoleHostsListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  await requireConsoleAuth(event);
  const data = await readValidatedBodySafe(event, consoleHostsListInputSchema);
  try {
    return await getBackendServices().adminConsole.listHosts(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
