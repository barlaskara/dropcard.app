import { deviceRegisterInputSchema, type DeviceRegisterOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";

export default defineEventHandler(async (event): Promise<DeviceRegisterOutput> => {
  await enforceRateLimit(event, "device:register", 15, 60_000);
  const data = await readValidatedBodySafe(event, deviceRegisterInputSchema);
  try {
    return await getBackendServices().identity.register(data);
  } catch (err) {
    handleDomainError(err, event);
  }
});
