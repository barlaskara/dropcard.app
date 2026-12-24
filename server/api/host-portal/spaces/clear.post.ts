import { hostPortalSpaceClearInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:spaces:clear", 10, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalSpaceClearInputSchema);
  try {
    return await getBackendServices().hostPortal.clearSpace(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
