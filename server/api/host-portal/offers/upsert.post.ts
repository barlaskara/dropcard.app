import { hostPortalOfferUpsertInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:offers:upsert", 20, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalOfferUpsertInputSchema);
  try {
    return await getBackendServices().hostPortal.upsertOffer(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
