import { spacePostVoteInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:feed:vote", 60, 60_000);
  const data = await readValidatedBodySafe(event, spacePostVoteInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().spaceFeed.votePost(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
