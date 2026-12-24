import type { LocationReverseOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<LocationReverseOutput> => {
  await enforceRateLimit(event, "location:reverse", 30, 60_000);
  try {
    return await getBackendServices().location.reverse(getQuery(event));
  } catch (err) {
    handleDomainError(err, event);
  }
});
