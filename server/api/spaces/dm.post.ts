import { spaceDmInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  enforceRateLimit(event, "spaces:dm", 15, 60_000);
  const data = await readValidatedBodySafe(event, spaceDmInputSchema);
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.sendDm(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
