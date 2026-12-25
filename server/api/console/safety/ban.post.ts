import { consoleUserBanInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const admin = await requireConsoleAuth(event, { minRole: "super_admin" });
  await enforceRateLimit(event, "console:safety:ban", 25, 60_000);
  const data = await readValidatedBodySafe(event, consoleUserBanInputSchema);
  try {
    return await getBackendServices().adminConsole.setUserBan(admin, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
