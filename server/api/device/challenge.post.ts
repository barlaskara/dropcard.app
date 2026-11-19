import { z } from "zod";

const schema = z.object({ deviceId: z.string().uuid() });

export default defineEventHandler(async (event) => {
  enforceRateLimit(event, "device:challenge", 20, 60_000);
  const data = await readValidatedBodySafe(event, schema);
  void maybeRunScheduledCleanup().catch(() => {});

  const { data: device } = await supabaseAdmin
    .from("devices")
    .select("id, revoked_at")
    .eq("id", data.deviceId)
    .maybeSingle();
  if (!device || device.revoked_at) return { nonce: null as string | null, unknown: true };

  await supabaseAdmin
    .from("device_challenges")
    .delete()
    .eq("device_id", device.id)
    .lt("expires_at", new Date().toISOString());

  const nonce = `${crypto.randomUUID()}${crypto.randomUUID()}`;
  await supabaseAdmin.from("device_challenges").insert({ nonce, device_id: device.id });
  return { nonce, unknown: false };
});
