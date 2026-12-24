import { hostPortalSpaceSettingsInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:spaces:settings", 20, 60_000);
  const data = await readValidatedBodySafe(event, hostPortalSpaceSettingsInputSchema);
  try {
    return await getBackendServices().hostPortal.updateSpaceSettings(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
