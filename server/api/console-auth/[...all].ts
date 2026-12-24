import { toWebRequest } from "h3";
import { getConsoleAdminAuth } from "../../utils/better-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  const path = event.path || "";
  if (event.method.toUpperCase() === "POST") {
    if (path.includes("/email-otp/send-verification-otp")) {
      await enforceRateLimit(event, "console-auth:otp:send", 8, 60_000);
    } else if (path.includes("/sign-in/email-otp") || path.includes("/email-otp/verify-email")) {
      await enforceRateLimit(event, "console-auth:otp:verify", 12, 60_000);
    } else if (path.includes("/passkey/verify-authentication")) {
      await enforceRateLimit(event, "console-auth:passkey:verify", 20, 60_000);
    }
  }

  return await getConsoleAdminAuth().handler(toWebRequest(event));
});
