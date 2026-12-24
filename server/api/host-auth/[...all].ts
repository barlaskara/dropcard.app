import { toWebRequest } from "h3";
import { getHostPortalAuth } from "../../utils/better-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  const path = event.path || "";
  if (event.method.toUpperCase() === "POST") {
    if (path.includes("/email-otp/send-verification-otp")) {
      await enforceRateLimit(event, "host-auth:otp:send", 10, 60_000);
    } else if (path.includes("/sign-up/email") || path.includes("/sign-in/email")) {
      await enforceRateLimit(event, "host-auth:password", 15, 60_000);
    } else if (path.includes("/passkey/verify-authentication")) {
      await enforceRateLimit(event, "host-auth:passkey:verify", 25, 60_000);
    }
  }

  return await getHostPortalAuth().handler(toWebRequest(event));
});
