import { toWebRequest } from "h3";
import { getDropNoteAuth } from "../../utils/better-auth";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  const path = event.path || "";
  if (event.method.toUpperCase() === "POST") {
    if (path.includes("/email-otp/send-verification-otp")) {
      await enforceRateLimit(event, "auth:otp:send", 10, 60_000);
    } else if (path.includes("/sign-in/email-otp") || path.includes("/email-otp/verify-email")) {
      await enforceRateLimit(event, "auth:otp:verify", 15, 60_000);
    } else if (path.includes("/passkey/verify-authentication")) {
      await enforceRateLimit(event, "auth:passkey:verify", 25, 60_000);
    }
  }

  return await getDropNoteAuth().handler(toWebRequest(event));
});
