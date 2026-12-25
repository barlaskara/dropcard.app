import {
  consoleEmailTemplateTestSendInputSchema,
  type ConsoleEmailTemplateTestSendOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailTemplateTestSendOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-templates:test-send", 5, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailTemplateTestSendInputSchema, {
    fallbackMessage: "Invalid email template test-send request.",
  });
  try {
    return await getBackendServices().adminConsole.testSendEmailTemplate(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
