import { spaceCheckoutInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:checkout", 30, 60_000);
  const data = await readValidatedBodySafe(event, spaceCheckoutInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.checkout(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
