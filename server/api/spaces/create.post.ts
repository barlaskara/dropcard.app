import { spaceCreateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:create", 15, 60_000);
  const data = await readValidatedBodySafe(event, spaceCreateInputSchema, {
    fallbackMessage: "Invalid space data.",
  });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.createSpace(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
