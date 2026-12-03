import { spaceCommentsListInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  const data = await readValidatedBodySafe(event, spaceCommentsListInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().spaceFeed.listComments(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
