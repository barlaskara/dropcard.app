import type { LocationSearchOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<LocationSearchOutput> => {
  try {
    return await getBackendServices().location.search(getQuery(event));
  } catch (err) {
    handleDomainError(err);
  }
});
