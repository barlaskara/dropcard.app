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
  roundCoarseCoord,
} from "~~/shared/matchbox/types";

const schema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  shortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  joinedSpaceIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  activeSpaceIds: z.array(safeSpaceSlugSchema).max(30).optional(),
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

  const requestedShortIds = Array.from(
    new Set([
      ...(data.shortIds ?? []),
      ...(data.shortId ? [data.shortId] : []),
    ]),
  );

  // Persist presence metadata (with strictly 2-decimal ~1.1 km rounded coordinates)
  let effectiveLat: number | undefined;
  let effectiveLng: number | undefined;

  if (identity.deviceId) {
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
          ? { lat: roundCoarseCoord(data.lat), lng: roundCoarseCoord(data.lng) }
          : {}),
        ...(data.locationLabel !== undefined ? { locationLabel: data.locationLabel } : {}),
        ...(data.radiusKm !== undefined ? { radiusKm: data.radiusKm } : {}),
        ...(data.filterGenders !== undefined ? { filterGenders: data.filterGenders } : {}),
        ...(data.filterMinAge !== undefined ? { filterMinAge: data.filterMinAge } : {}),
        ...(data.filterMaxAge !== undefined ? { filterMaxAge: data.filterMaxAge } : {}),
        ...(data.joinedSpaceIds !== undefined ? { joinedSpaceIds: data.joinedSpaceIds } : {}),
        ...(data.activeSpaceIds !== undefined ? { activeSpaceIds: data.activeSpaceIds } : {}),
      };
      if (data.clearLocation) {
        delete nextMeta.lat;
        delete nextMeta.lng;
        delete nextMeta.locationLabel;
      }

      effectiveLat = nextMeta.lat;
      effectiveLng = nextMeta.lng;

      const nextLabel = serializeDevicePresence(nextMeta);
      await supabaseAdmin
        .from("devices")
        .update({ label: nextLabel, user_id: userId, last_seen_at: new Date().toISOString() })
        .eq("id", identity.deviceId);
    }
  } else if (data.lat !== undefined && data.lng !== undefined) {
    effectiveLat = roundCoarseCoord(data.lat);
    effectiveLng = roundCoarseCoord(data.lng);
  }

  const hasLocation = typeof effectiveLat === "number" && typeof effectiveLng === "number";
  const visitorKey = identity.deviceId ? `device:${identity.deviceId}` : `user:${userId}`;

  // Resolve active & joined spaces to check into (and detect deleted/expired spaces)
  const spaceByShortId = new Map<string, { id: string; active: boolean; expired: boolean }>();
  if (requestedShortIds.includes("open")) {
    const openRow = await ensureOpenSpaceRow();
    if (openRow) spaceByShortId.set("open", { ...openRow, expired: false });
  }
  const allNonOpenShortIds = Array.from(
    new Set([
      ...requestedShortIds.filter((s) => s !== "open"),
      ...(data.joinedSpaceIds ?? []).filter((s) => s !== "open"),
    ]),
  );
  const nowMs = Date.now();
  if (allNonOpenShortIds.length > 0) {
    const { data: foundSpaces } = await supabaseAdmin
      .from("spaces")
      .select("id, short_id, active, ends_at")
      .in("short_id", allNonOpenShortIds);
    for (const sp of foundSpaces ?? []) {
      const expired = Boolean(sp.ends_at && new Date(sp.ends_at).getTime() <= nowMs);
      spaceByShortId.set(sp.short_id, { id: sp.id, active: Boolean(sp.active), expired });
    }
  }

  const missingShortIds = allNonOpenShortIds.filter((s) => {
    const sp = spaceByShortId.get(s);
    return !sp || sp.expired;
  });

  // Clean any deleted/expired spaces out of device metadata immediately
  if (missingShortIds.length > 0 && identity.deviceId) {
    const missingSet = new Set(missingShortIds);
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("label, user_id")
      .eq("id", identity.deviceId)
      .maybeSingle();
    if (dev && (!dev.user_id || dev.user_id === userId)) {
      const cur = parseDevicePresence(dev.label);
      const nextJoined = (cur.joinedSpaceIds ?? ["open"]).filter((id) => !missingSet.has(id));
      if (!nextJoined.includes("open")) nextJoined.unshift("open");
      const nextActive = (cur.activeSpaceIds ?? []).filter((id) => !missingSet.has(id));
      await supabaseAdmin
        .from("devices")
        .update({
          label: serializeDevicePresence({
            ...cur,
            joinedSpaceIds: nextJoined,
            activeSpaceIds: nextActive,
          }),
        })
        .eq("id", identity.deviceId);
    }
  }

  const nowIso = new Date().toISOString();
  const checkedInSpaceDbIds = new Set<string>();
  const liveVisitorsBySpace: Record<string, number> = {};
  const sinceIso = new Date(nowMs - 30 * 60 * 1000).toISOString();

  for (const shortId of requestedShortIds) {
    const sp = spaceByShortId.get(shortId);
    if (!sp || !sp.active || sp.expired) continue;

    // Symmetric anti-abuse rule: Open Nearby requires GPS detection before appearing in pool_checkins
    if (shortId === "open" && !hasLocation) {
      await supabaseAdmin
        .from("pool_checkins")
        .delete()
        .eq("space_id", sp.id)
        .eq("user_id", userId);
      continue;
    }

    await supabaseAdmin.from("pool_checkins").upsert(
      {
        space_id: sp.id,
        visitor_key: visitorKey,
        device_id: identity.deviceId ?? null,
        user_id: userId,
        last_seen_at: nowIso,
      },
      { onConflict: "space_id,visitor_key" },
    );
    checkedInSpaceDbIds.add(sp.id);

    const { count } = await supabaseAdmin
      .from("pool_checkins")
      .select("visitor_key", { count: "exact", head: true })
      .eq("space_id", sp.id)
      .gte("last_seen_at", sinceIso);
    liveVisitorsBySpace[shortId] = count ?? 1;
  }

  // When full activeSpaceIds list is provided, delete any stale checkins outside activeSpaceIds (symmetric visibility)
  if (data.activeSpaceIds !== undefined) {
    const { data: myCheckins } = await supabaseAdmin
      .from("pool_checkins")
      .select("space_id")
      .eq("user_id", userId);
    const staleSpaceIds = (myCheckins ?? [])
      .map((r) => r.space_id)
      .filter((id) => !checkedInSpaceDbIds.has(id));
    if (staleSpaceIds.length > 0) {
      await supabaseAdmin
        .from("pool_checkins")
        .delete()
        .eq("user_id", userId)
        .in("space_id", staleSpaceIds);
    }
  }

  const primaryShortId = data.shortId ?? requestedShortIds[0];
  const primaryVisitors = primaryShortId ? (liveVisitorsBySpace[primaryShortId] ?? 0) : 0;
  const { balance } = await computeAccountBalances(userId);

  return {
    ok: true as const,
    liveVisitors: primaryVisitors,
    liveVisitorsBySpace,
    missingShortIds,
    balance,
  };
});
