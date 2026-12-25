import { consoleOperatorUpdateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:operators:update", 20, 60_000);
  const data = await readValidatedBodySafe(event, consoleOperatorUpdateInputSchema, {
    fallbackMessage: "Invalid operator update request.",
  });
  try {
    return await getBackendServices().adminConsole.updateOperator(admin, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
