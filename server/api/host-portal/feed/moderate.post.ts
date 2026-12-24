import { hostPortalFeedModerateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:feed:moderate", 30, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalFeedModerateInputSchema);
  try {
    return await getBackendServices().hostPortal.moderateSpaceFeed(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
