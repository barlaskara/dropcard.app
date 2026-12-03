import { spaceOffersListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  await requireAuth(event);
  const data = await readValidatedBodySafe(event, spaceOffersListInputSchema);
  try {
    return await getBackendServices().radar.listOffers(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
