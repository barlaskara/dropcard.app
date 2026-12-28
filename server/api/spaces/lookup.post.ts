import { spaceLookupInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:lookup", 30, 60_000);
  const data = await readValidatedBodySafe(event, spaceLookupInputSchema, {
    fallbackMessage: "Enter a valid space code.",
  });
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.lookupSpace(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
