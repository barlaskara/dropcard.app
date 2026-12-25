import {
  consolePreviewSendEmailInputSchema,
  type ConsolePreviewSendEmailOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsolePreviewSendEmailOutput> => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email:preview-send", 60, 60_000);
  const input = await readValidatedBodySafe(event, consolePreviewSendEmailInputSchema, {
    fallbackMessage: "Invalid email preview request.",
  });
  try {
    return await getBackendServices().adminConsole.previewComposedEmail(input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
