import { spaceHiInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:hi", 30, 60_000);
  const data = await readValidatedBodySafe(event, spaceHiInputSchema);
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.sendHi(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
