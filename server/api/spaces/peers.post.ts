import { spacePeersInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "spaces:peers", 60, 60_000);
  const auth = await requireAuth(event);
  const data = await readValidatedBodySafe(event, spacePeersInputSchema);
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.listPeers(auth.userId, identity, data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
