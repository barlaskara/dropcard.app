import { spaceRedeemInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:redeem", 15, 60_000);
  const data = await readValidatedBodySafe(event, spaceRedeemInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.redeemOffer(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
