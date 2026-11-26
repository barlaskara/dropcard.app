import { deleteCookie, getCookie, getHeader } from "h3";
import { DEVICE_SESSION_HEADER, extractDeviceSessionToken } from "@dropnote/backend";
import type { DeviceLogoutOutput } from "@dropnote/contracts";
import { getOptionalSupabaseAuth } from "../../utils/auth";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { DEVICE_COOKIE } from "../../utils/device-session";

export default defineEventHandler(async (event): Promise<DeviceLogoutOutput> => {
  const sessionToken = extractDeviceSessionToken({
    cookieToken: getCookie(event, DEVICE_COOKIE),
    headerToken: getHeader(event, DEVICE_SESSION_HEADER),
  });
  const auth = await getOptionalSupabaseAuth(event);
  deleteCookie(event, DEVICE_COOKIE, { path: "/" });

  try {
    return await getBackendServices().identity.logoutSession({
      sessionToken,
      authUserId: auth?.userId ?? null,
    });
  } catch (err) {
    handleDomainError(err, event);
  }
});
