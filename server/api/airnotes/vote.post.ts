import { airNoteVoteInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "airnotes:vote", 45, 60_000);
  const data = await readValidatedBodySafe(event, airNoteVoteInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().airNotes.vote(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
