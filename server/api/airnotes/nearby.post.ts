import { airNotesNearbyInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "airnotes:nearby", 60, 60_000);
  const auth = await getOptionalAuth(event);
  const data = await readValidatedBodySafe(event, airNotesNearbyInputSchema);
  const identity = auth ? await resolveIdentity(event) : null;
  try {
    return await getBackendServices().airNotes.listNearby(
      auth
        ? { userId: auth.userId, deviceId: identity?.deviceId ?? null, role: auth.role }
        : null,
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
