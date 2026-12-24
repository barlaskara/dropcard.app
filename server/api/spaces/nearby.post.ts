import { nearbySpacesInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await getOptionalAuth(event);
  await enforceRateLimit(event, "spaces:nearby", 60, 60_000);
  const data = await readValidatedBodySafe(event, nearbySpacesInputSchema);
  try {
    return await getBackendServices().radar.listNearbySpaces(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
