import { setHeader } from "h3";
import { DEVICE_SESSION_HEADER } from "@dropnote/backend";
import { deviceVerifyInputSchema, type DeviceVerifyOutput } from "@dropnote/contracts";
import { getOptionalAuth } from "../../utils/auth";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { setDeviceCookie } from "../../utils/device-session";

export default defineEventHandler(async (event): Promise<DeviceVerifyOutput> => {
  await enforceRateLimit(event, "device:verify", 20, 60_000);
  const data = await readValidatedBodySafe(event, deviceVerifyInputSchema);
  const auth = await getOptionalAuth(event);

  try {
    const verified = await getBackendServices().identity.verify({
      ...data,
      authUserId: auth?.userId ?? null,
    });

    setDeviceCookie(event, verified.sessionToken);
    setHeader(event, DEVICE_SESSION_HEADER, verified.sessionToken);

    return {
      deviceId: verified.deviceId,
      userId: verified.userId,
    };
  } catch (err) {
    handleDomainError(err, event);
  }
});
