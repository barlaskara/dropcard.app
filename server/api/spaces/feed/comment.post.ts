import { spaceCommentCreateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:feed:comment", 30, 60_000);
  const data = await readValidatedBodySafe(event, spaceCommentCreateInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().spaceFeed.createComment(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
