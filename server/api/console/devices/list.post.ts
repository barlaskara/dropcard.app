import {
  consoleDevicesListInputSchema,
  type ConsoleDevicesListOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleDevicesListOutput> => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:devices:list", 60, 60_000);
  const input = await readValidatedBodySafe(event, consoleDevicesListInputSchema, {
    allowEmpty: true,
    fallbackMessage: "Invalid device list query.",
  });
  try {
    return await getBackendServices().adminConsole.listDevices(input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
