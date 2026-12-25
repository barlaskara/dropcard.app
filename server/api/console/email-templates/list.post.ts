import type { ConsoleEmailTemplatesListOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailTemplatesListOutput> => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-templates:list", 60, 60_000);
  try {
    return await getBackendServices().adminConsole.listEmailTemplates();
  } catch (err) {
    handleDomainError(err, event);
  }
});
