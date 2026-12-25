import {
  consoleEmailTemplateResetInputSchema,
  type ConsoleEmailTemplateUpdateOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsoleEmailTemplateUpdateOutput> => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email-templates:reset", 20, 60_000);
  const input = await readValidatedBodySafe(event, consoleEmailTemplateResetInputSchema, {
    fallbackMessage: "Invalid email template reset request.",
  });
  try {
    return await getBackendServices().adminConsole.resetEmailTemplate(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
