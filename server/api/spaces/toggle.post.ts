import { z } from "zod";
import { findOwnedSpaceOrNull } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  active: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  const owned = await findOwnedSpaceOrNull(
    event,
    data.shortId,
    auth.userId,
    data.anonToken,
    "Only the host of this Space can toggle its status.",
  );
  if (!owned) return { ok: true };
  await supabaseAdmin.from("spaces").update({ active: data.active }).eq("id", owned.space.id);
  if (!data.active) {
    // Symmetric host pause: remove live check-ins so nobody remains visible in a paused space
    await supabaseAdmin.from("pool_checkins").delete().eq("space_id", owned.space.id);
  }
  return { ok: true };
});
