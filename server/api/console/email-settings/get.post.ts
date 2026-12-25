import type { ConsoleEmailSettingsGetOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailSettingsGetOutput> => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-settings:get", 60, 60_000);
  try {
    return await getBackendServices().adminConsole.getEmailSettings();
  } catch (err) {
    handleDomainError(err, event);
  }
});
