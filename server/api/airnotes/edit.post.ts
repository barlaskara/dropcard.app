import { airNoteEditInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  await enforceRateLimit(event, "airnotes:edit", 30, 60_000);
  const data = await readValidatedBodySafe(event, airNoteEditInputSchema);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().airNotes.editNote(
      { userId: auth.userId, deviceId: identity.deviceId, role: auth.role },
      data,
    );
  } catch (err) {
    handleDomainError(err, event);
  }
});
