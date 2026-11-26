import { deleteCookie } from "h3";
import type { DeviceIdentityOutput } from "@dropnote/contracts";
import { DEVICE_COOKIE } from "../../utils/device-session";
import { resolveIdentity } from "../../utils/identity";

export default defineEventHandler(async (event): Promise<DeviceIdentityOutput> => {
  const identity = await resolveIdentity(event);
  if (identity.requiresRotation) {
    deleteCookie(event, DEVICE_COOKIE, { path: "/" });
  }
  return {
    deviceId: identity.deviceId,
    userId: identity.userId,
    hasSession: Boolean(identity.deviceId),
    requiresRotation: identity.requiresRotation,
    deviceMismatch: identity.deviceMismatch,
  };
});
