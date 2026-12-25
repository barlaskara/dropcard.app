import {
  consoleEmailSettingsUpdateInputSchema,
  type ConsoleEmailSettingsUpdateOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailSettingsUpdateOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-settings:update", 20, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailSettingsUpdateInputSchema, {
    fallbackMessage: "Invalid email settings update.",
  });
  try {
    return await getBackendServices().adminConsole.updateEmailSettings(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
