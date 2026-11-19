import { z } from "zod";
import { parseDevicePresence } from "../../utils/spaces";

const schema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export default defineEventHandler(async (event) => {
  const auth = await requireSupabaseAuth(event);
  const data = await readValidatedBodySafe(event, schema);
  void maybeRunScheduledCleanup().catch(() => {});
  const identity = await resolveIdentity(event, data.anonToken);
  const userId = auth.userId;

  const { data: space } = await supabaseAdmin
    .from("spaces")
    .select("id, active")
    .eq("short_id", data.shortId)
    .maybeSingle();
  if (!space || !space.active) return { peers: [] };

  const myVisitorKey = identity.deviceId ? `device:${identity.deviceId}` : `user:${userId}`;

  const sinceIso = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: rows } = await supabaseAdmin
    .from("pool_checkins")
    .select("visitor_key, device_id, user_id, last_seen_at")
    .eq("space_id", space.id)
    .gte("last_seen_at", sinceIso)
    .order("last_seen_at", { ascending: false })
    .limit(60);

  // Only include signed-in peers (excluding caller's own device/account)
  const others = (rows ?? []).filter(
    (r) =>
      Boolean(r.user_id) &&
      r.user_id !== userId &&
      r.visitor_key !== myVisitorKey &&
      (!identity.deviceId || r.device_id !== identity.deviceId) &&
      Boolean(r.device_id),
  );
  if (others.length === 0) return { peers: [] };

  const deviceIds = Array.from(
    new Set([
      ...(identity.deviceId ? [identity.deviceId] : []),
      ...others.map((o) => o.device_id).filter((x): x is string => Boolean(x)),
    ]),
  );
  const { data: deviceRows } = await supabaseAdmin
    .from("devices")
    .select("id, label, user_id")
    .in("id", deviceIds);

  const devMap = new Map((deviceRows ?? []).map((d) => [d.id, d]));
  const myMeta = identity.deviceId ? parseDevicePresence(devMap.get(identity.deviceId)?.label) : null;
  const myHiSet = new Set(myMeta?.hiTo ?? []);

  const userIds = Array.from(
    new Set(others.map((o) => o.user_id).filter((x): x is string => Boolean(x))),
  );
  const nameMap = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profs } = await supabaseAdmin
      .from("profiles")
      .select("id, first_name")
      .in("id", userIds);
    for (const p of profs ?? []) {
      if (p.first_name) nameMap.set(p.id, p.first_name);
    }
  }

  const mutualChatByDevice = new Map<string, string>();
  if (identity.deviceId && isSafePostgrestValue(identity.deviceId)) {
    const { data: myChats } = await supabaseAdmin
      .from("chats")
      .select("id, device_a, device_b, expires_at")
      .or(`device_a.eq.${identity.deviceId},device_b.eq.${identity.deviceId}`);
    const nowMs = Date.now();
    for (const c of myChats ?? []) {
      if (c.expires_at && new Date(c.expires_at).getTime() < nowMs) continue;
      const otherDev = c.device_a === identity.deviceId ? c.device_b : c.device_a;
      if (otherDev) mutualChatByDevice.set(otherDev, c.id);
    }
  }

  const peers = others.map((row) => {
    const targetId = row.device_id as string;
    const dev = devMap.get(targetId);
    const meta = parseDevicePresence(dev?.label);
    const anonymity = meta.anonymity ?? 0.2;
    // Privacy: mask real first name when a peer sets high anonymity (>= 0.7)
    const profileName = anonymity < 0.7 && row.user_id ? nameMap.get(row.user_id) : undefined;
    const theyHiMe = Boolean(identity.deviceId && (meta.hiTo ?? []).includes(identity.deviceId));
    const mutualChatId = mutualChatByDevice.get(targetId) ?? null;
    const idleMs = Date.now() - new Date(row.last_seen_at).getTime();

    return {
      id: targetId,
      avatarSeed: meta.avatarSeed || targetId,
      displayHint: profileName || meta.displayHint || `Visitor #${targetId.slice(0, 4).toUpperCase()}`,
      caption: meta.caption || "Checked into this space",
      pool: data.shortId,
      presence: (idleMs > 10 * 60 * 1000 ? "idle" : "active") as "active" | "idle",
      anonymity,
      registered: true,
      sentYouHi: theyHiMe,
      alreadySentByMe: myHiSet.has(targetId),
      mutualChatId,
      lastSeenAt: new Date(row.last_seen_at).getTime(),
    };
  });

  return { peers };
});
