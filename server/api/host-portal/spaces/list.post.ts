import { getBackendServices, handleDomainError } from "../../../utils/container";
import { requireHostAuth } from "../../../utils/plane-auth";

export default defineEventHandler(async (event) => {
  const host = await requireHostAuth(event);
  try {
    return await getBackendServices().hostPortal.listSpaces(host.hostUserId);
  } catch (err) {
    handleDomainError(err, event);
  }
});
