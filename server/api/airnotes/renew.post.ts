import { airNoteRenewInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "airnotes:renew", 20, 60_000);
  const data = await readValidatedBodySafe(event, airNoteRenewInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().airNotes.renew(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
