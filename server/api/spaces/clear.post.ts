import { spaceClearInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "spaces:clear", 15, 60_000);
  const data = await readValidatedBodySafe(event, spaceClearInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().radar.clearSpace(
      auth.userId,
      { deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
