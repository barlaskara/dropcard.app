import { hostPortalSpaceToggleInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:spaces:toggle", 20, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalSpaceToggleInputSchema);
  try {
    return await getBackendServices().hostPortal.toggleSpace(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
