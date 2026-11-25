import { requireSupabaseAuth } from "../../utils/auth";
import { ensureEmailDeviceForUser } from "../../utils/identity";
import { enforceRateLimit } from "../../utils/validate";

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "device:register-email", 20, 60_000);
  const auth = await requireSupabaseAuth(event);
  const { deviceId } = await ensureEmailDeviceForUser(event, auth.userId);
  return { deviceId };
});
