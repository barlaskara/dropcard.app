import { z } from "zod";

const schema = z.object({ endpoint: z.string().url().max(2048) });

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
  return { ok: true as const };
});
