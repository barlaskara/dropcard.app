import { consoleOpenFeedModerateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireConsoleAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const admin = await requireConsoleAuth(event);
  await enforceRateLimit(event, "console:open-feed:moderate", 40, 60_000);
  const data = await readValidatedBodySafe(event, consoleOpenFeedModerateInputSchema);
  try {
    return await getBackendServices().adminConsole.moderateOpenFeed(admin, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
