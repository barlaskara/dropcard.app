import {
  consoleEmailSettingsTestInputSchema,
  type ConsoleEmailSettingsTestOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailSettingsTestOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-settings:test", 10, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailSettingsTestInputSchema, {
    allowEmpty: true,
    fallbackMessage: "Invalid SMTP test request.",
  });
  try {
    return await getBackendServices().adminConsole.testEmailSettings(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
