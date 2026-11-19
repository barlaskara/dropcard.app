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
  type GenderOption,
  type Peer,
} from "~~/shared/matchbox/types";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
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

  const activeLat = data.lat ?? myStoredMeta.lat;
  const activeLng = data.lng ?? myStoredMeta.lng;
  const hasLocation = typeof activeLat === "number" && typeof activeLng === "number";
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

  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select("id, active")
    .eq("short_id", data.shortId)
    .maybeSingle();

  if (!space || !space.active) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: data.shortId === "open" && !hasLocation,
    };
  }

  // Open Nearby requires the user to set GPS or a city/area for up-to-50 km geo-filtering
  if (data.shortId === "open" && !hasLocation) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation: null,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: true,
    };
  }

  const myVisitorKey = identity.deviceId ? `device:${identity.deviceId}` : `user:${userId}`;
  const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: rows } = await supabaseAdmin
    .from("pool_checkins")
    .select("visitor_key, device_id, user_id, last_seen_at")
    .eq("space_id", space.id)
    .gte("last_seen_at", sinceIso)
    .order("last_seen_at", { ascending: false })
    .limit(120);

  // Dedupe by signed-in user_id (keep most recent device checkin per peer)
  const seenUsers = new Set<string>();
  const others: Array<{
    visitor_key: string;
    device_id: string;
    user_id: string;
    last_seen_at: string;
  }> = [];

  for (const r of rows ?? []) {
    if (!r.user_id || !r.device_id) continue;
    if (r.user_id === userId) continue;
    if (r.visitor_key === myVisitorKey) continue;
    if (identity.deviceId && r.device_id === identity.deviceId) continue;
    if (seenUsers.has(r.user_id)) continue;
    seenUsers.add(r.user_id);
    others.push({
      visitor_key: r.visitor_key,
      device_id: r.device_id,
      user_id: r.user_id,
      last_seen_at: r.last_seen_at,
    });
  }

  if (others.length === 0) {
    return {
      peers: [] as Peer[],
      balance: account.balance,
      myLocation,
      radiusKm,
      filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
      needsLocation: false,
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

    // Geo-distance filtering for Open Nearby
    let distanceKm: number | null = null;
    if (hasLocation && typeof meta.lat === "number" && typeof meta.lng === "number") {
      distanceKm = haversineKm(activeLat!, activeLng!, meta.lat, meta.lng);
    }
    if (data.shortId === "open") {
      if (distanceKm === null || distanceKm > radiusKm) {
        continue;
      }
    }

    // Gender filter
    if (genderSet.size > 0) {
      if (!prof?.gender || !genderSet.has(prof.gender)) continue;
    }

    // Age range filter (only exclude null age when user narrowed range from default 18-99)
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
      pool: data.shortId,
      presence: (idleMs > 10 * 60 * 1000 ? "idle" : "active") as "active" | "idle",
      anonymity,
      registered: true,
      distanceKm,
      locationLabel: meta.locationLabel ?? null,
      alreadySentByMe,
      dmSentByMe,
      mutualChatId,
      lastSeenAt: new Date(row.last_seen_at).getTime(),
    });
  }

  // Sort closest first in Open Nearby, most recently active first in hosted spaces
  if (data.shortId === "open") {
    projected.sort((a, b) => (a.distanceKm ?? 999) - (b.distanceKm ?? 999));
  }

  return {
    peers: projected.slice(0, 60),
    balance: account.balance,
    myLocation,
    radiusKm,
    filters: { genders: filterGenders, minAge: filterMinAge, maxAge: filterMaxAge },
    needsLocation: false,
  };
});
