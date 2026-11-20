import { z } from "zod";
import {
  GenderSchema,
  computeAccountBalances,
  defaultRadiusKm,
  haversineKm,
  parseDevicePresence,
} from "../../utils/spaces";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  MAX_RADAR_RADIUS_KM,
  roundCoarseCoord,
  type GenderOption,
  type Peer,
  type SharedSpaceRef,
} from "~~/shared/matchbox/types";

const schema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  shortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().min(1).max(MAX_RADAR_RADIUS_KM).optional(),
  filterGenders: z.array(GenderSchema).max(4).optional(),
  filterMinAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
  filterMaxAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  const account = await computeAccountBalances(userId);
  const myStoredMeta = account.latestMeta;

  // Determine requested active spaces (symmetric: caller only sees peers in spaces where caller is active)
  const requestedShortIds =
    data.shortIds !== undefined
      ? Array.from(new Set(data.shortIds))
      : data.shortId
        ? [data.shortId]
        : (myStoredMeta.activeSpaceIds ?? ["open"]);

  const rawLat = data.lat ?? myStoredMeta.lat;
  const rawLng = data.lng ?? myStoredMeta.lng;
  const hasLocation = typeof rawLat === "number" && typeof rawLng === "number";
  const activeLat = hasLocation ? roundCoarseCoord(rawLat!) : undefined;
  const activeLng = hasLocation ? roundCoarseCoord(rawLng!) : undefined;

  const radiusKm = data.radiusKm ?? defaultRadiusKm(myStoredMeta);
  const filterGenders: GenderOption[] =
    data.filterGenders !== undefined ? data.filterGenders : (myStoredMeta.filterGenders ?? []);
  const rawMinAge = data.filterMinAge ?? myStoredMeta.filterMinAge ?? DEFAULT_MIN_AGE;
  const rawMaxAge = data.filterMaxAge ?? myStoredMeta.filterMaxAge ?? DEFAULT_MAX_AGE;
  const filterMinAge = Math.min(rawMinAge, rawMaxAge);
  const filterMaxAge = Math.max(rawMinAge, rawMaxAge);
  const ageFilterActive = filterMinAge > DEFAULT_MIN_AGE || filterMaxAge < DEFAULT_MAX_AGE;

  const myLocation = hasLocation
    ? {
        lat: activeLat!,
        lng: activeLng!,
        label: myStoredMeta.locationLabel || "Current area",
      }
    : null;

  const includesOpen = requestedShortIds.includes("open");
  const openNeedsLocation = includesOpen && !hasLocation;
  const nonOpenShortIds = requestedShortIds.filter((s) => s !== "open");

  if (requestedShortIds.length === 0) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: false,
      openNeedsLocation: false,
      allPaused: true,
      missingShortIds: [] as string[],
      pausedByHostShortIds: [] as string[],
    };
  }

  // Spaces to actually query (skip "open" if GPS not detected yet; hosted spaces work without GPS)
  const queryShortIds = [
    ...(includesOpen && hasLocation ? ["open"] : []),
    ...nonOpenShortIds,
  ];

  if (queryShortIds.length === 0) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation: null,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: openNeedsLocation,
      openNeedsLocation,
      allPaused: false,
      missingShortIds: [] as string[],
      pausedByHostShortIds: [] as string[],
    };
  }

  const { data: spaceRows } = await supabaseAdmin
    .from("spaces")
    .select("id, short_id, name, active, ends_at")
    .in("short_id", queryShortIds);

  const nowMs = Date.now();
  const foundByShortId = new Map((spaceRows ?? []).map((s) => [s.short_id, s]));
  const missingShortIds: string[] = [];
  const pausedByHostShortIds: string[] = [];

  for (const sid of nonOpenShortIds) {
    const row = foundByShortId.get(sid);
    const expired = Boolean(row?.ends_at && new Date(row.ends_at).getTime() <= nowMs);
    if (!row || expired) {
      missingShortIds.push(sid);
    } else if (!row.active) {
      pausedByHostShortIds.push(sid);
    }
  }

  const activeSpaceRows = (spaceRows ?? []).filter((s) => {
    const expired = Boolean(s.ends_at && new Date(s.ends_at).getTime() <= nowMs);
    return Boolean(s.active) && !expired;
  });

  const liveNonOpenCount = activeSpaceRows.filter((s) => s.short_id !== "open").length;

  if (activeSpaceRows.length === 0) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: openNeedsLocation && liveNonOpenCount === 0,
      openNeedsLocation,
      allPaused: false,
      missingShortIds,
      pausedByHostShortIds,
    };
  }

  const spaceByDbId = new Map(
    activeSpaceRows.map((s) => [
      s.id,
      {
        id: s.short_id,
        name: s.short_id === "open" ? "Open Nearby" : s.name,
      },
    ]),
  );

  const myVisitorKey = identity.deviceId ? `device:${identity.deviceId}` : `user:${userId}`;
  const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();

  const { data: rows } = await supabaseAdmin
    .from("pool_checkins")
    .select("space_id, visitor_key, device_id, user_id, last_seen_at")
    .in(
      "space_id",
      activeSpaceRows.map((s) => s.id),
    )
    .gte("last_seen_at", sinceIso)
    .order("last_seen_at", { ascending: false })
    .limit(250);

  // Dedupe by signed-in user_id across all active spaces, collecting sharedSpaces[]
  const peerAgg = new Map<
    string,
    {
      device_id: string;
      user_id: string;
      last_seen_at: string;
      sharedSpaces: Map<string, SharedSpaceRef>;
    }
  >();

  for (const r of rows ?? []) {
    if (!r.user_id || !r.device_id) continue;
    if (r.user_id === userId) continue;
    if (r.visitor_key === myVisitorKey) continue;
    if (identity.deviceId && r.device_id === identity.deviceId) continue;

    const spaceInfo = spaceByDbId.get(r.space_id);
    if (!spaceInfo) continue;

    const existing = peerAgg.get(r.user_id);
    if (!existing) {
      const spMap = new Map<string, SharedSpaceRef>();
      spMap.set(spaceInfo.id, spaceInfo);
      peerAgg.set(r.user_id, {
        device_id: r.device_id,
        user_id: r.user_id,
        last_seen_at: r.last_seen_at,
        sharedSpaces: spMap,
      });
    } else {
      existing.sharedSpaces.set(spaceInfo.id, spaceInfo);
      if (new Date(r.last_seen_at).getTime() > new Date(existing.last_seen_at).getTime()) {
        existing.last_seen_at = r.last_seen_at;
        existing.device_id = r.device_id;
      }
    }
  }

  const others = Array.from(peerAgg.values());
  if (others.length === 0) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: openNeedsLocation && liveNonOpenCount === 0,
      openNeedsLocation,
      allPaused: false,
      missingShortIds,
      pausedByHostShortIds,
    };
  }

  const deviceIds = Array.from(new Set(others.map((o) => o.device_id)));
  const { data: deviceRows } = await supabaseAdmin
    .from("devices")
    .select("id, label, user_id")
    .in("id", deviceIds);
  const devMap = new Map((deviceRows ?? []).map((d) => [d.id, d]));

  const userIds = Array.from(new Set(others.map((o) => o.user_id)));
  const profileMap = new Map<
    string,
    {
      first_name: string | null;
      age: number | null;
      gender: GenderOption | null;
      bio: string | null;
      interests: string[];
      photo_url: string | null;
      avatar_mode: "photo" | "cartoon";
    }
  >();

  if (userIds.length > 0) {
    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name, age, gender, bio, interests, photo_url, avatar_mode")
      .in("id", userIds);
    for (const p of profs ?? []) {
      profileMap.set(p.id, {
        first_name: p.first_name ?? null,
        age: typeof p.age === "number" ? p.age : null,
        gender:
          p.gender === "woman" ||
          p.gender === "man" ||
          p.gender === "nonbinary" ||
          p.gender === "other"
            ? p.gender
            : null,
        bio: p.bio ?? null,
        interests: Array.isArray(p.interests) ? p.interests.slice(0, 8) : [],
        photo_url: p.photo_url ?? null,
        avatar_mode: p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon",
      });
    }
  }

  // Active chats by peer user or device
  const mutualChatByUser = new Map<string, string>();
  const mutualChatByDevice = new Map<string, string>();
  const chatFilters: string[] = [];
  if (isSafePostgrestValue(userId)) {
    chatFilters.push(`participant_a_id.eq.${userId}`, `participant_b_id.eq.${userId}`);
  }
  if (identity.deviceId && isSafePostgrestValue(identity.deviceId)) {
    chatFilters.push(`device_a.eq.${identity.deviceId}`, `device_b.eq.${identity.deviceId}`);
  }
  if (chatFilters.length > 0) {
    const { data: myChats } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, participant_a_id, participant_b_id, expires_at")
      .or(chatFilters.join(","));
    const nowMs = Date.now();
    for (const c of myChats ?? []) {
      if (c.expires_at && new Date(c.expires_at).getTime() < nowMs) continue;
      const otherUser = c.participant_a_id === userId ? c.participant_b_id : c.participant_a_id;
      if (otherUser) mutualChatByUser.set(otherUser, c.id);
      if (identity.deviceId) {
        const otherDev = c.device_a === identity.deviceId ? c.device_b : c.device_a;
        if (otherDev) mutualChatByDevice.set(otherDev, c.id);
      }
    }
  }

  // Pending DM requests sent by caller
  const pendingDmUsers = new Set<string>(account.activeDmTargetUsers);
  const pendingDmDevices = new Set<string>(account.activeDmTargetDevices);
  if (isSafePostgrestValue(userId)) {
    const { data: sentReqs } = await supabaseAdmin
      .from("contact_requests")
      .select("to_device, to_user")
      .eq("from_user", userId)
      .eq("status", "pending");
    for (const r of sentReqs ?? []) {
      if (r.to_device) pendingDmDevices.add(r.to_device);
      if (r.to_user) pendingDmUsers.add(r.to_user);
    }
  }

  const genderSet = new Set(filterGenders);
  const projected: Peer[] = [];

  for (const row of others) {
    const targetId = row.device_id;
    const dev = devMap.get(targetId);
    const meta = parseDevicePresence(dev?.label);
    const prof = profileMap.get(row.user_id);

    const sharedList = Array.from(row.sharedSpaces.values());
    const hasNonOpenSpace = sharedList.some((s) => s.id !== "open");
    const hasOpenSpace = sharedList.some((s) => s.id === "open");

    // Distance calculation from 2-decimal (~1.1 km) rounded coordinates
    let distanceKm: number | null = null;
    if (hasLocation && typeof meta.lat === "number" && typeof meta.lng === "number") {
      distanceKm = haversineKm(
        activeLat!,
        activeLng!,
        roundCoarseCoord(meta.lat),
        roundCoarseCoord(meta.lng),
      );
    }

    // Distance radius applies to Open Nearby; hosted venue spaces work without requiring GPS
    const passesOpenDistance = hasOpenSpace && distanceKm !== null && distanceKm <= radiusKm;
    const keptSpaces = sharedList.filter((s) => (s.id === "open" ? passesOpenDistance : true));

    if (keptSpaces.length === 0) {
      continue;
    }

    // Gender filter applies across ALL active spaces
    if (genderSet.size > 0) {
      if (!prof?.gender || !genderSet.has(prof.gender)) continue;
    }

    // Age filter applies across ALL active spaces (when narrowed from default 18-99)
    if (ageFilterActive) {
      if (prof?.age == null) continue;
      if (prof.age < filterMinAge || prof.age > filterMaxAge) continue;
    }

    const anonymity = meta.anonymity ?? 0.2;
    const profileName = anonymity < 0.85 && prof?.first_name ? prof.first_name : undefined;
    const mutualChatId =
      mutualChatByUser.get(row.user_id) ?? mutualChatByDevice.get(targetId) ?? null;
    const idleMs = Date.now() - new Date(row.last_seen_at).getTime();

    const alreadySentByMe =
      account.activeHiTargetDevices.has(targetId) || account.activeHiTargetUsers.has(row.user_id);
    const dmSentByMe = pendingDmDevices.has(targetId) || pendingDmUsers.has(row.user_id);

    // Prefer a hosted venue space as primary pool label if shared, else open
    const primarySpace = keptSpaces.find((s) => s.id !== "open") ?? keptSpaces[0]!;

    projected.push({
      id: targetId,
      avatarSeed: meta.avatarSeed || targetId,
      avatarMode: prof?.avatar_mode === "photo" && prof.photo_url ? "photo" : "cartoon",
      photoUrl: prof?.avatar_mode === "photo" && prof.photo_url ? prof.photo_url : null,
      avatarConfig: meta.avatarConfig ?? null,
      displayHint: profileName || meta.displayHint || `Visitor #${targetId.slice(0, 4).toUpperCase()}`,
      age: prof?.age ?? null,
      gender: prof?.gender ?? null,
      bio: prof?.bio ?? null,
      interests: prof?.interests ?? [],
      caption: meta.caption || (prof?.bio ? "" : "Checked in nearby"),
      pool: primarySpace.id,
      sharedSpaces: keptSpaces,
      presence: (idleMs > 10 * 60 * 1000 ? "idle" : "active") as "active" | "idle",
      anonymity,
      registered: true,
      distanceKm: hasOpenSpace && passesOpenDistance ? distanceKm : hasNonOpenSpace ? distanceKm : null,
      locationLabel: meta.locationLabel ?? null,
      alreadySentByMe,
      dmSentByMe,
      mutualChatId,
      lastSeenAt: new Date(row.last_seen_at).getTime(),
    });
  }

  // Sort: shared hosted venue spaces first (most recently active), then closest Open Nearby distance
  projected.sort((a, b) => {
    const aVenue = (a.sharedSpaces ?? []).some((s) => s.id !== "open") ? 1 : 0;
    const bVenue = (b.sharedSpaces ?? []).some((s) => s.id !== "open") ? 1 : 0;
    if (aVenue !== bVenue) return bVenue - aVenue;
    if (a.distanceKm != null && b.distanceKm != null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return b.lastSeenAt - a.lastSeenAt;
  });

  return {
    peers: projected.slice(0, 80),
    balance: account.balance,
    myLocation,
    radiusKm,
    filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
    needsLocation: openNeedsLocation && liveNonOpenCount === 0,
    openNeedsLocation,
    allPaused: false,
    missingShortIds,
    pausedByHostShortIds,
  };
});
