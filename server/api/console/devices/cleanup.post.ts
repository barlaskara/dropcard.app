import {
  consoleDevicesCleanupInputSchema,
  type ConsoleDevicesCleanupOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleDevicesCleanupOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:devices:cleanup", 10, 60_000);
  const input = await readValidatedBodySafe(event, consoleDevicesCleanupInputSchema, {
    allowEmpty: true,
    fallbackMessage: "Invalid device cleanup request.",
  });
  try {
    return await getBackendServices().adminConsole.cleanupDevices(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
