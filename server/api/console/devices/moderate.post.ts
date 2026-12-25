import {
  consoleDeviceModerateInputSchema,
  type ConsoleDeviceModerateOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleDeviceModerateOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:devices:moderate", 30, 60_000);
  const input = await readValidatedBodySafe(event, consoleDeviceModerateInputSchema, {
    fallbackMessage: "Invalid device moderation request.",
  });
  try {
    return await getBackendServices().adminConsole.moderateDevice(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
