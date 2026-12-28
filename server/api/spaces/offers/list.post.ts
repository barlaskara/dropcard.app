import { spaceOffersListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  await requireAuth(event);
  await enforceRateLimit(event, "spaces:offers:list", 60, 60_000);
  const data = await readValidatedBodySafe(event, spaceOffersListInputSchema);
  try {
    return await getBackendServices().radar.listOffers(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
