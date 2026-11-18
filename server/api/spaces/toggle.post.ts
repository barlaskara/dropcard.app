import { z } from "zod";
import { findOwnedSpaceOrNull } from "../../utils/spaces";

const schema = z.object({
  shortId: z.string().trim().min(2).max(40),
  active: z.boolean(),
  anonToken: z.string().min(16).max(128).optional(),
});

export default defineEventHandler(async (event) => {
  const data = await readValidatedBodySafe(event, schema);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    data.anonToken,
    "Only the host of this pool can toggle its status.",
  );
  if (!owned) return { ok: true };
  await supabaseAdmin.from("spaces").update({ active: data.active }).eq("id", owned.space.id);
  return { ok: true };
});
