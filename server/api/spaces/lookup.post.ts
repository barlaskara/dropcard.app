import { spaceLookupInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "spaces:lookup", 30, 60_000);
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, spaceLookupInputSchema, {
    fallbackMessage: "Enter a valid space code.",
  });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.lookupSpace(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
