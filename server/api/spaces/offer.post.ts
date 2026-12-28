import { spaceOfferInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:offer", 20, 60_000);
  const data = await readValidatedBodySafe(event, spaceOfferInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.upsertOffer(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
