import { spaceCheckinInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "spaces:checkin", 30, 60_000);
  const auth = await requireAuth(event);
  const data = await readValidatedBodySafe(event, spaceCheckinInputSchema);
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().radar.checkin(
      auth.userId,
      { deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
