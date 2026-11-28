import type { DeviceIdentityOutput } from "@dropnote/contracts";
import { clearDeviceCookie } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";

export default defineEventHandler(async (event): Promise<DeviceIdentityOutput> => {
  const identity = await resolveIdentity(event);
  if (identity.requiresRotation) {
    clearDeviceCookie(event);
  }
  return {
    deviceId: identity.deviceId,
    userId: identity.userId,
    hasSession: Boolean(identity.deviceId),
    requiresRotation: identity.requiresRotation,
    deviceMismatch: identity.deviceMismatch,
  };
});
