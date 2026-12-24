import { deviceBindInputSchema, type DeviceBindOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<DeviceBindOutput> => {
  await enforceRateLimit(event, "chats:bind", 20, 60_000);
  const auth = await requireAuth(event);
  const data = await readValidatedBodySafe(event, deviceBindInputSchema, { allowEmpty: true });
  const identity = await resolveIdentity(event, data.anonToken);
  try {
    return await getBackendServices().identity.bindDeviceToAccount({
      userId: auth.userId,
      identity,
    });
  } catch (err) {
    handleDomainError(err, event);
  }
});
