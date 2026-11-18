import { getCookie } from "h3";
import { z } from "zod";

const schema = z.object({ label: z.string().max(64).optional() });

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  const deviceId = await verifyDeviceSession(getCookie(event, DEVICE_COOKIE));
  if (!deviceId) return { adopted: false as const };

  await supabaseAdmin
    .from("devices")
    .update({ user_id: auth.userId, label: data.label ?? null })
    .eq("id", deviceId);

  return { adopted: true as const, deviceId };
});
