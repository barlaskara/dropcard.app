import { spaceWaveInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:wave", 30, 60_000);
  const data = await readValidatedBodySafe(event, spaceWaveInputSchema);
  const identity = await requireIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.sendWave(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
