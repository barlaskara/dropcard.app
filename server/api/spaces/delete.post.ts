import { z } from "zod";
import { findOwnedSpaceOrNull } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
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
    "Only the host of this Space can delete it.",
  );
  if (!owned) return { ok: true, checkedOutCount: 0 };
  const { checkedOutCount } = await cleanupPoolArtifacts(owned.space.id, owned.space.short_id);
  return { ok: true, checkedOutCount };
});
