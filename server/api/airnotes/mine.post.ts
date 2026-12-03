import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireAuth(event);
  const identity = await resolveIdentity(event);
  try {
    return await getBackendServices().airNotes.listMine({
      userId: auth.userId,
      deviceId: identity.deviceId,
      role: auth.role,
    });
  } catch (err) {
    handleDomainError(err, event);
  }
});
