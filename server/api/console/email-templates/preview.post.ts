import {
  consoleEmailTemplatePreviewInputSchema,
  type ConsoleEmailTemplatePreviewOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event): Promise<ConsoleEmailTemplatePreviewOutput> => {
  await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:email-templates:preview", 60, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailTemplatePreviewInputSchema, {
    fallbackMessage: "Invalid email template preview request.",
  });
  try {
    return await getBackendServices().adminConsole.previewEmailTemplate(input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
