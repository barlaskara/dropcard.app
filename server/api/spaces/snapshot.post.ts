import { z } from "zod";
import { parseDevicePresence, serializeDevicePresence } from "../../utils/spaces";

const schema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
  /** Client's currently joined space shortIds so we only sync spaces relevant to this user and detect host deletions */
  joinedShortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema, { allowEmpty: true });
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  // Read device's stored joinedSpaceIds as well so we catch removed spaces across sessions
  let storedDeviceLabel: string | null = null;
  let storedJoined: string[] = [];
  if (identity.deviceId) {
    const { data: dev } = await supabaseAdmin
      .from("devices")
      .select("label, user_id")
      .eq("id", identity.deviceId)
      .maybeSingle();
    if (dev && (!dev.user_id || dev.user_id === userId)) {
      storedDeviceLabel = dev.label;
      storedJoined = parseDevicePresence(dev.label).joinedSpaceIds ?? [];
    }
  }

  const trackedJoinedIds = Array.from(
    new Set(
      [...(data.joinedShortIds ?? []), ...storedJoined].filter(
        (id) => typeof id === "string" && id.length > 0 && id !== "open",
      ),
    ),
  );

  // Fetch ONLY: (1) open space, (2) spaces hosted by caller, (3) spaces caller has joined
  const byDbId = new Map<
    string,
    {
      id: string;
      short_id: string;
      name: string;
      category: string | null;
      description: string | null;
      host_id: string | null;
      host_device_id: string | null;
      active: boolean | null;
      ends_at: string | null;
      created_at: string;
    }
  >();

  const selectCols =
    "id, short_id, name, category, description, host_id, host_device_id, active, ends_at, created_at";

  const { data: hostedByUser } = await supabaseAdmin
    .from("spaces")
    .select(selectCols)
    .eq("host_id", userId)
    .order("created_at", { ascending: false })
    .limit(50);
  for (const s of hostedByUser ?? []) byDbId.set(s.id, s);

  if (identity.deviceId) {
    const { data: hostedByDevice } = await supabaseAdmin
      .from("spaces")
      .select(selectCols)
      .is("host_id", null)
      .eq("host_device_id", identity.deviceId)
      .limit(50);
    for (const s of hostedByDevice ?? []) byDbId.set(s.id, s);
  }

  const lookupShortIds = Array.from(new Set(["open", ...trackedJoinedIds]));
  if (lookupShortIds.length > 0) {
    const { data: joinedRows } = await supabaseAdmin
      .from("spaces")
      .select(selectCols)
      .in("short_id", lookupShortIds);
    for (const s of joinedRows ?? []) byDbId.set(s.id, s);
  }

  const nowMs = Date.now();
  const foundAliveShortIds = new Set<string>();
  const validSpaces: Array<typeof byDbId extends Map<string, infer V> ? V : never> = [];

  for (const s of byDbId.values()) {
    const expired = Boolean(s.ends_at && new Date(s.ends_at).getTime() <= nowMs);
    if (expired && s.short_id !== "open") {
      continue;
    }
    foundAliveShortIds.add(s.short_id);
    validSpaces.push(s);
  }

  // Any non-open joined space that no longer exists (deleted by host) or expired
  const missingShortIds = trackedJoinedIds.filter((id) => !foundAliveShortIds.has(id));

  // Auto-clean dead space IDs out of caller's stored device metadata
  if (missingShortIds.length > 0 && identity.deviceId && storedDeviceLabel !== null) {
    const missingSet = new Set(missingShortIds);
    const meta = parseDevicePresence(storedDeviceLabel);
    const hadDead =
      (meta.joinedSpaceIds ?? []).some((id) => missingSet.has(id)) ||
      (meta.activeSpaceIds ?? []).some((id) => missingSet.has(id));
    if (hadDead) {
      const nextJoined = (meta.joinedSpaceIds ?? ["open"]).filter((id) => !missingSet.has(id));
      if (!nextJoined.includes("open")) nextJoined.unshift("open");
      const nextActive = (meta.activeSpaceIds ?? []).filter((id) => !missingSet.has(id));
      await supabaseAdmin
        .from("devices")
        .update({
          label: serializeDevicePresence({
            ...meta,
            joinedSpaceIds: nextJoined,
            activeSpaceIds: nextActive,
          }),
        })
        .eq("id", identity.deviceId);
    }
  }

  if (validSpaces.length === 0) {
    return { pools: [], missingShortIds };
  }

  const spaceIds = validSpaces.map((s) => s.id);
  const { data: offerRows } = await supabaseAdmin
    .from("space_offers")
    .select("id, space_id, title, discount_label, code, terms, active, redemptions_count")
    .in("space_id", spaceIds);

  const sinceIso = new Date(nowMs - 30 * 60 * 1000).toISOString();
  const { data: checkinRows } = await supabaseAdmin
    .from("pool_checkins")
    .select("space_id, visitor_key, last_seen_at")
    .in("space_id", spaceIds)
    .gte("last_seen_at", sinceIso);

  const offersBySpace = new Map((offerRows ?? []).map((o) => [o.space_id, o]));
  const liveCounts = new Map<string, number>();
  for (const c of checkinRows ?? []) {
    liveCounts.set(c.space_id, (liveCounts.get(c.space_id) ?? 0) + 1);
  }

  validSpaces.sort(
    (a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime(),
  );

  const pools = validSpaces.map((s) => {
    const offer = offersBySpace.get(s.id);
    const hostedByMe =
      s.short_id !== "open" &&
      (s.host_id === userId ||
        (s.host_id == null && identity.deviceId != null && s.host_device_id === identity.deviceId));
    return {
      id: s.short_id,
      dbId: s.id,
      name: s.name,
      category: (s.category || "other") as string,
      blurb: s.description || "Hosted space · checked in via QR or invite code.",
      hostedByMe,
      active: Boolean(s.active),
      createdAt: new Date(s.created_at).getTime(),
      liveVisitors: liveCounts.get(s.id) ?? 0,
      offer:
        offer && (offer.active || hostedByMe)
          ? {
              title: offer.title,
              discountLabel: offer.discount_label,
              code: offer.code,
              terms: offer.terms,
              active: Boolean(offer.active),
              redemptions: offer.redemptions_count ?? 0,
            }
          : undefined,
    };
  });

  return { pools, missingShortIds };
});
