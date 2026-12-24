import { createError } from "h3";
import { getVapidConfig, VapidConfigError } from "../../utils/push";

export default defineEventHandler(async (event) => {
  await enforceRateLimit(event, "push:public-key", 60, 60_000);
  try {
    const { publicKey } = await getVapidConfig();
    return { publicKey };
  } catch (err) {
    if (err instanceof VapidConfigError) {
      console.error("[push] VAPID configuration error:", err.message);
      throw createError({
        statusCode: 503,
        statusMessage: "Push notifications are not configured on this server.",
      });
    }
    throw err;
  }
});
