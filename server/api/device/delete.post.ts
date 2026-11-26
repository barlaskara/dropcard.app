import { deleteCookie } from "h3";
import { deviceDeleteInputSchema, type DeviceDeleteOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";

export default defineEventHandler(async (event): Promise<DeviceDeleteOutput> => {
  enforceRateLimit(event, "device:delete", 5, 60_000);
  const data = await readValidatedBodySafe(event, deviceDeleteInputSchema, {
    fallbackMessage: "Type DELETE to confirm deleting anonymous device data.",
  });
  const identity = await resolveIdentity(event, data.anonToken);

  try {
    const result = await getBackendServices().identity.deleteAnonymousDevice({
      identity,
      fallbackAnonToken: data.anonToken ?? null,
    });
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
    return result;
  } catch (err) {
    handleDomainError(err, event);
  }
});
