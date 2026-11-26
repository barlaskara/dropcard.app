import { getRequestProtocol, setCookie, setHeader } from "h3";
import { DEVICE_SESSION_HEADER } from "@dropnote/backend";
import { deviceVerifyInputSchema, type DeviceVerifyOutput } from "@dropnote/contracts";
import { getBackendServices, handleDomainError } from "../../utils/container";
import { DEVICE_COOKIE, DEVICE_SESSION_MAX_AGE } from "../../utils/device-session";

export default defineEventHandler(async (event): Promise<DeviceVerifyOutput> => {
  enforceRateLimit(event, "device:verify", 20, 60_000);
  const data = await readValidatedBodySafe(event, deviceVerifyInputSchema);

  try {
    const verified = await getBackendServices().identity.verify(data);

    const isHttps =
      getRequestProtocol(event, { xForwardedProto: true }) === "https" ||
      process.env.NODE_ENV === "production";

    setCookie(event, DEVICE_COOKIE, verified.sessionToken, {
      httpOnly: true,
      sameSite: isHttps ? "none" : "lax",
      secure: isHttps,
      path: "/",
      maxAge: DEVICE_SESSION_MAX_AGE,
    });
    setHeader(event, DEVICE_SESSION_HEADER, verified.sessionToken);

    return {
      deviceId: verified.deviceId,
      userId: verified.userId,
    };
  } catch (err) {
    handleDomainError(err, event);
  }
});
