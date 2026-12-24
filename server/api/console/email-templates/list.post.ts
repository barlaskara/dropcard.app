import type { ConsoleEmailTemplatesListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event): Promise<ConsoleEmailTemplatesListOutput> => {
  await requireConsoleAuth(event);
  try {
    return await getBackendServices().adminConsole.listEmailTemplates();
  } catch (err) {
    handleDomainError(err, event);
  }
});
