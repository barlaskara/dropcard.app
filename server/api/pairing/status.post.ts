import { z } from "zod";

const schema = z.object({ code: z.string().min(4).max(16) });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const identity = await requireIdentity(event);

  const { data: row } = await supabaseAdmin
    .from("pairing_codes")
    .select("code, source_device, claimed_at, expires_at")
    .eq("code", data.code)
    .maybeSingle();
  if (!row || row.source_device !== identity.deviceId) {
    return { status: "unknown" as const };
  }
  if (row.claimed_at) return { status: "paired" as const };
  if (new Date(row.expires_at).getTime() < Date.now()) {
    await supabaseAdmin.from("pairing_codes").delete().eq("code", row.code);
    return { status: "expired" as const };
  }
  return { status: "waiting" as const };
});
