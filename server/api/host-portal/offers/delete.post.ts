import { hostPortalOfferDeleteInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:offers:delete", 20, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalOfferDeleteInputSchema);
  try {
    return await getBackendServices().hostPortal.deleteOffer(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
