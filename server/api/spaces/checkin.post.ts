import { z } from "zod";
import {
  AvatarConfigSchema,
  GenderSchema,
  computeAccountBalances,
  ensureOpenSpaceRow,
  parseDevicePresence,
  serializeDevicePresence,
} from "../../utils/spaces";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  MAX_RADAR_RADIUS_KM,
} from "~~/shared/matchbox/types";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
  caption: z.string().max(60).optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  avatarConfig: AvatarConfigSchema.optional(),
  displayHint: z.string().max(32).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationLabel: z.string().trim().max(60).optional(),
  clearLocation: z.boolean().optional(),
  radiusKm: z.number().min(1).max(MAX_RADAR_RADIUS_KM).optional(),
  filterGenders: z.array(GenderSchema).max(4).optional(),
  filterMinAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
  filterMaxAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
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

  const hasPresenceUpdate =
    data.caption !== undefined ||
    data.anonymity !== undefined ||
    data.avatarSeed !== undefined ||
    data.avatarConfig !== undefined ||
    data.displayHint !== undefined ||
    (data.lat !== undefined && data.lng !== undefined) ||
    data.locationLabel !== undefined ||
    data.clearLocation === true ||
    data.radiusKm !== undefined ||
    data.filterGenders !== undefined ||
    data.filterMinAge !== undefined ||
    data.filterMaxAge !== undefined;

  if (identity.deviceId && hasPresenceUpdate) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("label, user_id")
      .eq("id", identity.deviceId)
      .maybeSingle();

    if (dev && (!dev.user_id || dev.user_id === userId)) {
      const current = parseDevicePresence(dev.label);
      const nextMeta = {
        ...current,
        ...(data.caption !== undefined ? { caption: data.caption } : {}),
        ...(data.anonymity !== undefined ? { anonymity: data.anonymity } : {}),
        ...(data.avatarSeed !== undefined ? { avatarSeed: data.avatarSeed } : {}),
        ...(data.avatarConfig !== undefined ? { avatarConfig: data.avatarConfig } : {}),
        ...(data.displayHint !== undefined ? { displayHint: data.displayHint } : {}),
        ...(data.lat !== undefined && data.lng !== undefined
          ? { lat: data.lat, lng: data.lng }
          : {}),
        ...(data.locationLabel !== undefined ? { locationLabel: data.locationLabel } : {}),
        ...(data.radiusKm !== undefined ? { radiusKm: data.radiusKm } : {}),
        ...(data.filterGenders !== undefined ? { filterGenders: data.filterGenders } : {}),
        ...(data.filterMinAge !== undefined ? { filterMinAge: data.filterMinAge } : {}),
        ...(data.filterMaxAge !== undefined ? { filterMaxAge: data.filterMaxAge } : {}),
      };
      if (data.clearLocation) {
        delete nextMeta.lat;
        delete nextMeta.lng;
        delete nextMeta.locationLabel;
      }

      const nextLabel = serializeDevicePresence(nextMeta);
      await supabaseAdmin
        .from("devices")
        .update({ label: nextLabel, user_id: userId, last_seen_at: new Date().toISOString() })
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

  const { balance } = await computeAccountBalances(userId);

  return { ok: true as const, liveVisitors: count ?? 1, balance };
});
