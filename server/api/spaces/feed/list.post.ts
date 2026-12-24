import { spaceFeedListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "spaces:feed:list", 60, 60_000);
  const auth = await requireAuth(event);
  const data = await readValidatedBodySafe(event, spaceFeedListInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().spaceFeed.listFeed(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
