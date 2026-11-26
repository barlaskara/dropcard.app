import { profileUpdateInputSchema } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, profileUpdateInputSchema);
  const needsDeviceSync =
    data.avatarConfig !== undefined ||
    data.anonymity !== undefined ||
    data.avatarSeed !== undefined;
  const actor = needsDeviceSync ? await resolveIdentity(event, data.anonToken) : undefined;
  try {
    return await getBackendServices().profile.update(auth.userId, data, actor);
  } catch (err) {
    handleDomainError(err, event);
  }
});
