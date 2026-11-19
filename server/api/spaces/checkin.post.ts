import { z } from "zod";
import { ensureOpenSpaceRow, parseDevicePresence, serializeDevicePresence } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
  caption: z.string().max(60).optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  displayHint: z.string().max(32).optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  let space: { id: string; active: boolean } | null = null;
  if (data.shortId === "open") {
    space = await ensureOpenSpaceRow();
  } else {
    const { data: found } = await supabaseAdmin
      .from("spaces")
      .select("id, active")
      .eq("short_id", data.shortId)
      .maybeSingle();
    space = found ?? null;
  }

  if (!space || !space.active) {
    return { ok: false as const, liveVisitors: 0 };
  }

  if (
    identity.deviceId &&
    (data.caption !== undefined ||
      data.anonymity !== undefined ||
      data.avatarSeed !== undefined ||
      data.displayHint !== undefined)
  ) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("label, user_id")
      .eq("id", identity.deviceId)
      .maybeSingle();

    if (dev && (!dev.user_id || dev.user_id === userId)) {
      const current = parseDevicePresence(dev.label);
      const nextLabel = serializeDevicePresence({
        ...current,
        ...(data.caption !== undefined ? { caption: data.caption } : {}),
        ...(data.anonymity !== undefined ? { anonymity: data.anonymity } : {}),
        ...(data.avatarSeed !== undefined ? { avatarSeed: data.avatarSeed } : {}),
        ...(data.displayHint !== undefined ? { displayHint: data.displayHint } : {}),
      });
      await supabaseAdmin
        .from("devices")
        .update({ label: nextLabel, user_id: userId })
        .eq("id", identity.deviceId);
    }
  }

  const visitorKey = identity.deviceId ? `device:${identity.deviceId}` : `user:${userId}`;

  await supabaseAdmin.from("pool_checkins").upsert(
    {
      space_id: space.id,
      visitor_key: visitorKey,
      device_id: identity.deviceId ?? null,
      user_id: userId,
      last_seen_at: new Date().toISOString(),
    },
    { onConflict: "space_id,visitor_key" },
  );

  const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { count } = await supabaseAdmin
    .from("pool_checkins")
    .select("visitor_key", { count: "exact", head: true })
    .eq("space_id", space.id)
    .gte("last_seen_at", sinceIso);

  return { ok: true as const, liveVisitors: count ?? 1 };
});
