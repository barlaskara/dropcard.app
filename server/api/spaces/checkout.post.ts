import { z } from "zod";
import { parseDevicePresence, serializeDevicePresence } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  /** When true (Check Out / Leave), removes hosted space from joinedSpaceIds too */
  leave: z.boolean().optional().default(false),
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select("id")
    .eq("short_id", data.shortId)
    .maybeSingle();

  let liveVisitors = 0;
  if (space) {
    // Symmetric deactivation: remove caller's live presence rows from this space
    await supabaseAdmin
      .from("pool_checkins")
      .delete()
      .eq("space_id", space.id)
      .eq("user_id", userId);

    if (identity.deviceId) {
      await supabaseAdmin
        .from("pool_checkins")
        .delete()
        .eq("space_id", space.id)
        .eq("visitor_key", `device:${identity.deviceId}`);
    }

    const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
    const { count } = await supabaseAdmin
      .from("pool_checkins")
      .select("visitor_key", { count: "exact", head: true })
      .eq("space_id", space.id)
      .gte("last_seen_at", sinceIso);
    liveVisitors = count ?? 0;
  }

  let nextActiveSpaceIds: string[] | undefined;
  let nextJoinedSpaceIds: string[] | undefined;

  if (identity.deviceId) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("label, user_id")
      .eq("id", identity.deviceId)
      .maybeSingle();

    if (dev && (!dev.user_id || dev.user_id === userId)) {
      const current = parseDevicePresence(dev.label);
      const curActive = current.activeSpaceIds ?? ["open"];
      const curJoined = current.joinedSpaceIds ?? ["open"];

      nextActiveSpaceIds = curActive.filter((id) => id !== data.shortId);
      nextJoinedSpaceIds =
        data.leave && data.shortId !== "open"
          ? curJoined.filter((id) => id !== data.shortId)
          : curJoined;

      await supabaseAdmin
        .from("devices")
        .update({
          label: serializeDevicePresence({
            ...current,
            activeSpaceIds: nextActiveSpaceIds,
            joinedSpaceIds: nextJoinedSpaceIds,
          }),
          user_id: userId,
        })
        .eq("id", identity.deviceId);
    }
  }

  return {
    ok: true as const,
    shortId: data.shortId,
    liveVisitors,
    activeSpaceIds: nextActiveSpaceIds,
    joinedSpaceIds: nextJoinedSpaceIds,
  };
});
