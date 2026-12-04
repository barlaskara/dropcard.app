import { hostPortalFeedListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  const data = await readValidatedBodySafe(event, hostPortalFeedListInputSchema);
  try {
    return await getBackendServices().hostPortal.listSpaceFeed(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
