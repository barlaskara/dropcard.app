import {
  consolePrepareEmailInputSchema,
  type ConsolePrepareEmailOutput,
} from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event): Promise<ConsolePrepareEmailOutput> => {
  await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:email:prepare", 60, 60_000);
  const input = await readValidatedBodySafe(event, consolePrepareEmailInputSchema, {
    fallbackMessage: "Invalid email draft preparation request.",
  });
  try {
    return await getBackendServices().adminConsole.prepareEmailDraft(input);
  } catch (err) {
    handleDomainError(err, event);
  }
});
