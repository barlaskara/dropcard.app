import {
  consoleEmailSettingsResetInputSchema,
  type ConsoleEmailSettingsUpdateOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailSettingsUpdateOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-settings:reset", 20, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailSettingsResetInputSchema, {
    allowEmpty: true,
    fallbackMessage: "Invalid email settings reset request.",
  });
  try {
    return await getBackendServices().adminConsole.resetEmailSettings(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
