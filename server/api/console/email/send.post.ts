import {
  consoleSendEmailInputSchema,
  type ConsoleSendEmailOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event): Promise<ConsoleSendEmailOutput> => {
  const admin = await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:email:send", 20, 60_000);
  const input = await readValidatedBodySafe(event, consoleSendEmailInputSchema, {
    fallbackMessage: "Invalid email send request.",
  });
  try {
    return await getBackendServices().adminConsole.sendEmail(admin, input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
