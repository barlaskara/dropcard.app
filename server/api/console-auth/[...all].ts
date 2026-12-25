import { toWebRequest } from "h3";
import { getConsoleAdminAuth } from "../../utils/better-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  const path = event.path || "";
  const method = event.method.toUpperCase();

  if (method === "POST") {
    if (path.includes("/email-otp/send-verification-otp")) {
      await enforceRateLimit(event, "console-auth:otp:send", 8, 60_000);
    } else if (path.includes("/sign-in/email-otp") || path.includes("/email-otp/verify-email")) {
      await enforceRateLimit(event, "console-auth:otp:verify", 12, 60_000);
    } else if (path.includes("/passkey/verify-authentication")) {
      await enforceRateLimit(event, "console-auth:passkey:verify", 20, 60_000);
    } else if (path.includes("/passkey/verify-registration")) {
      await enforceRateLimit(event, "console-auth:passkey:register", 15, 60_000);
    } else if (path.includes("/passkey/update-passkey")) {
      await enforceRateLimit(event, "console-auth:passkey:update", 20, 60_000);
    } else if (path.includes("/passkey/delete-passkey")) {
      await enforceRateLimit(event, "console-auth:passkey:delete", 15, 60_000);
    } else if (path.includes("/sign-out")) {
      await enforceRateLimit(event, "console-auth:sign-out", 30, 60_000);
    }
  } else if (method === "GET") {
    if (
      path.includes("/passkey/generate-register-options") ||
      path.includes("/passkey/generate-authenticate-options")
    ) {
      await enforceRateLimit(event, "console-auth:passkey:options", 20, 60_000);
    }
  }

  return await getConsoleAdminAuth().handler(toWebRequest(event));
});
