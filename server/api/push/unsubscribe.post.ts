import { z } from "zod";

const schema = z.object({ endpoint: z.string().url().max(2048) });

export default defineEventHandler(async (event) => {
  const data = schema.parse(await readBody(event));
  await supabaseAdmin.from("push_subscriptions").delete().eq("endpoint", data.endpoint);
  return { ok: true as const };
});
