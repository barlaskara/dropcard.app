import type { LocationReverseOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<LocationReverseOutput> => {
  try {
    return await getBackendServices().location.reverse(getQuery(event));
  } catch (err) {
    handleDomainError(err);
  }
});
