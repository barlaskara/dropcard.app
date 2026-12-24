import type { LocationSearchOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<LocationSearchOutput> => {
  await enforceRateLimit(event, "location:search", 30, 60_000);
  try {
    return await getBackendServices().location.search(getQuery(event));
  } catch (err) {
    handleDomainError(err, event);
  }
});
