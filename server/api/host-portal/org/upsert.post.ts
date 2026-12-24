import { hostOrgUpsertInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";
import { enforceRateLimit, readValidatedBodySafe } from "../../../utils/validate";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  await enforceRateLimit(event, "host-portal:org:upsert", 15, 60_000);
  const data = await readValidatedBodySafe(event, hostOrgUpsertInputSchema);
  try {
    return await getBackendServices().hostPortal.upsertOrg(host.hostUserId, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
