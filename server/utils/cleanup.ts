import { supabaseAdmin } from "./supabase";
import { isSafePostgrestValue } from "./server-utils";

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

let lastCleanupAt = 0;
let inFlightCleanup: Promise<void> | null = null;

function isExpiredIso(iso: string | null | undefined, thresholdMs: number): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts <= thresholdMs;
}

export function isChatExpired(
  chat: {
    kind?: string | null;
    expires_at?: string | null;
    last_activity_at?: string | null;
  },
  nowMs = Date.now(),
): boolean {
  if (chat.expires_at && isExpiredIso(chat.expires_at, nowMs)) {
    return true;
  }
  if (
    (chat.kind ?? "note") === "contact" &&
    isExpiredIso(chat.last_activity_at, nowMs - THIRTY_DAYS_MS)
  ) {
    return true;
  }
  return false;
}

export async function pruneDmNotesForDeletedRequests(
  deletedRequests: Array<{ id?: string | null; from_device?: string | null }>,
) {
  const reqIdsByDevice = new Map<string, Set<string>>();
  for (const req of deletedRequests) {
    if (!req.id || !req.from_device) continue;
    let set = reqIdsByDevice.get(req.from_device);
    if (!set) {
      set = new Set<string>();
      reqIdsByDevice.set(req.from_device, set);
    }
    set.add(req.id);
  }
  if (reqIdsByDevice.size === 0) return;

  const { parseDevicePresence, serializeDevicePresence } = await import("./spaces");
  const { data: devices } = await supabaseAdmin
    .from("devices")
    .select("id, label")
    .in("id", Array.from(reqIdsByDevice.keys()));

  for (const dev of devices ?? []) {
    const removeIds = reqIdsByDevice.get(dev.id);
    if (!removeIds || !dev.label) continue;
    const meta = parseDevicePresence(dev.label);
    if (!meta.dmNotes) continue;

    let changed = false;
    const nextDmNotes = { ...meta.dmNotes };
    for (const reqId of removeIds) {
      if (reqId in nextDmNotes) {
        delete nextDmNotes[reqId];
        changed = true;
      }
    }
    if (!changed) continue;

    await supabaseAdmin
      .from("devices")
      .update({ label: serializeDevicePresence({ ...meta, dmNotes: nextDmNotes }) })
      .eq("id", dev.id);
  }
}

async function deleteAnonymousDeviceAndCascade(
  deviceId: string,
  legacyAnonToken?: string | null,
): Promise<boolean> {
  // Atomically guard with user_id IS NULL so an account-linked device is never removed.
  const { data: deletedRows, error: delErr } = await supabaseAdmin
    .from("devices")
    .delete()
    .eq("id", deviceId)
    .is("user_id", null)
    .select("id");

  if (delErr || !deletedRows || deletedRows.length === 0) {
    return false;
  }

  // Clean dependent tables explicitly as well as FK cascades.
  await supabaseAdmin.from("device_challenges").delete().eq("device_id", deviceId);
  await supabaseAdmin.from("pairing_codes").delete().eq("source_device", deviceId);
  await supabaseAdmin
    .from("pairing_codes")
    .update({ claimed_by_device: null })
    .eq("claimed_by_device", deviceId);
  await supabaseAdmin.from("pool_checkins").delete().eq("device_id", deviceId);
  await supabaseAdmin.from("push_subscriptions").delete().eq("device_id", deviceId);
  await supabaseAdmin.from("contact_requests").delete().eq("from_device", deviceId);
  await supabaseAdmin.from("contact_requests").delete().eq("to_device", deviceId);
  await supabaseAdmin
    .from("offer_redemptions")
    .update({ redeemed_by_device: null })
    .eq("redeemed_by_device", deviceId);
  await supabaseAdmin
    .from("qr_codes")
    .delete()
    .eq("owner_device_id", deviceId)
    .is("owner_id", null);

  if (legacyAnonToken) {
    await supabaseAdmin
      .from("qr_codes")
      .delete()
      .eq("owner_anon_token", legacyAnonToken)
      .is("owner_device_id", null)
      .is("owner_id", null);
  }

  return true;
}

/**
 * Deletes anonymous device accounts (`user_id IS NULL`) once all of their
 * associated chats have expired and been removed (and they have no remaining
 * active notes, hosted spaces, or pending contact requests).
 */
export async function cleanupExpiredAnonymousDevices(options?: {
  candidateDeviceIds?: Array<string | null | undefined>;
  candidateAnonTokens?: Array<string | null | undefined>;
  includeIdleDevices?: boolean;
  nowMs?: number;
}): Promise<{ deletedDeviceIds: string[] }> {
  const nowMs = options?.nowMs ?? Date.now();
  const includeIdleDevices = options?.includeIdleDevices ?? true;
  const candidateDeviceIds = Array.from(
    new Set((options?.candidateDeviceIds ?? []).filter((id): id is string => Boolean(id))),
  );
  const candidateAnonTokens = Array.from(
    new Set((options?.candidateAnonTokens ?? []).filter((t): t is string => Boolean(t))),
  );

  const candidates = new Map<
    string,
    { id: string; legacy_anon_token: string | null; last_seen_at: string | null }
  >();
  const twentyFourHoursCutoffMs = nowMs - 24 * 60 * 60 * 1000;
  const twoHoursCutoffIso = new Date(nowMs - 2 * 60 * 60 * 1000).toISOString();

  if (candidateDeviceIds.length > 0) {
    const { data: devsById } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token, last_seen_at")
      .in("id", candidateDeviceIds)
      .is("user_id", null);
    for (const d of devsById ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, {
          id: d.id,
          legacy_anon_token: d.legacy_anon_token ?? null,
          last_seen_at: d.last_seen_at ?? null,
        });
      }
    }
  }

  if (candidateAnonTokens.length > 0) {
    const { data: devsByToken } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token, last_seen_at")
      .in("legacy_anon_token", candidateAnonTokens)
      .is("user_id", null);
    for (const d of devsByToken ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, {
          id: d.id,
          legacy_anon_token: d.legacy_anon_token ?? null,
          last_seen_at: d.last_seen_at ?? null,
        });
      }
    }
  }

  if (includeIdleDevices) {
    const idleCutoffIso = new Date(nowMs - FORTY_EIGHT_HOURS_MS).toISOString();
    const { data: idleDevs } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token, last_seen_at")
      .is("user_id", null)
      .lt("last_seen_at", idleCutoffIso)
      .limit(200);
    for (const d of idleDevs ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, {
          id: d.id,
          legacy_anon_token: d.legacy_anon_token ?? null,
          last_seen_at: d.last_seen_at ?? null,
        });
      }
    }
  }

  const deletedDeviceIds: string[] = [];

  for (const dev of candidates.values()) {
    // Preserve actively used anonymous devices within 24h inactivity grace window
    const seenMs = dev.last_seen_at ? Date.parse(dev.last_seen_at) : Number.NaN;
    if (!Number.isFinite(seenMs) || seenMs >= twentyFourHoursCutoffMs) {
      continue;
    }

    // 1. Check all chats associated with this device ID or legacy anon token
    const chatOrs: string[] = [];
    if (isSafePostgrestValue(dev.id)) {
      chatOrs.push(`device_a.eq.${dev.id}`, `device_b.eq.${dev.id}`);
    }
    if (isSafePostgrestValue(dev.legacy_anon_token)) {
      chatOrs.push(
        `anon_token_a.eq.${dev.legacy_anon_token}`,
        `anon_token_b.eq.${dev.legacy_anon_token}`,
      );
    }

    let hasActiveChat = false;
    if (chatOrs.length > 0) {
      const { data: devChats } = await supabaseAdmin
        .from("chats")
        .select("id, kind, qr_code_id, anon_token_b, device_b, participant_b_id, expires_at, last_activity_at")
        .or(chatOrs.join(","));

      for (const c of devChats ?? []) {
        if (isChatExpired(c, nowMs)) {
          await cleanupChatArtifacts({
            chatId: c.id,
            qrCodeId: c.qr_code_id,
            wasPendingUnjoined:
              c.anon_token_b == null && c.device_b == null && c.participant_b_id == null,
            pruneExpiredDevices: false,
          });
        } else {
          hasActiveChat = true;
        }
      }
    }
    if (hasActiveChat) continue;

    // 2. Ensure no active (unexpired) note QR codes / DrawCodes remain for this device
    const qrOrs: string[] = [];
    if (isSafePostgrestValue(dev.id)) {
      qrOrs.push(`owner_device_id.eq.${dev.id}`);
    }
    if (isSafePostgrestValue(dev.legacy_anon_token)) {
      qrOrs.push(`owner_anon_token.eq.${dev.legacy_anon_token}`);
    }
    if (qrOrs.length > 0) {
      const { data: devNotes } = await supabaseAdmin
        .from("qr_codes")
        .select("id, expires_at")
        .eq("kind", "note")
        .or(qrOrs.join(","));

      let hasActiveNote = false;
      for (const q of devNotes ?? []) {
        if (isExpiredIso(q.expires_at, nowMs)) {
          await cleanupQrNote(q.id, { pruneExpiredDevices: false });
        } else {
          hasActiveNote = true;
        }
      }
      if (hasActiveNote) continue;
    }

    // 3. Ensure no active Radar check-in remains
    const { data: activeCheckins } = await supabaseAdmin
      .from("pool_checkins")
      .select("space_id")
      .eq("device_id", dev.id)
      .gte("last_seen_at", twoHoursCutoffIso)
      .limit(1);
    if (activeCheckins && activeCheckins.length > 0) continue;

    // 4. Ensure no hosted spaces remain
    const { data: hostedSpaces } = await supabaseAdmin
      .from("spaces")
      .select("id")
      .eq("host_device_id", dev.id)
      .limit(1);
    if (hostedSpaces && hostedSpaces.length > 0) continue;

    // 4. Ensure no active pending contact requests remain
    if (isSafePostgrestValue(dev.id)) {
      const { data: pendingReqs } = await supabaseAdmin
        .from("contact_requests")
        .select("id")
        .eq("status", "pending")
        .or(`from_device.eq.${dev.id},to_device.eq.${dev.id}`)
        .limit(1);
      if (pendingReqs && pendingReqs.length > 0) continue;
    }

    const removed = await deleteAnonymousDeviceAndCascade(dev.id, dev.legacy_anon_token);
    if (removed) {
      deletedDeviceIds.push(dev.id);
    }
  }

  return { deletedDeviceIds };
}

export async function deleteNoteQrOnly(qrCodeId: string): Promise<void> {
  await supabaseAdmin
    .from("qr_codes")
    .delete()
    .eq("id", qrCodeId)
    .eq("kind", "note");
}

export async function cleanupChatArtifacts(options: {
  chatId: string;
  qrCodeId?: string | null;
  wasPendingUnjoined?: boolean;
  pruneExpiredDevices?: boolean;
  forceDeleteQr?: boolean;
}) {
  const { data: chatRow } = await supabaseAdmin
    .from("chats")
    .select(
      "id, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id",
    )
    .eq("id", options.chatId)
    .maybeSingle();

  const qrCodeId = options.qrCodeId ?? chatRow?.qr_code_id ?? null;
  const wasPendingUnjoined =
    options.wasPendingUnjoined ??
    Boolean(
      chatRow &&
        chatRow.anon_token_b == null &&
        chatRow.device_b == null &&
        chatRow.participant_b_id == null,
    );

  const { data: linkedRequests } = await supabaseAdmin
    .from("contact_requests")
    .select("id, from_device")
    .eq("chat_id", options.chatId);

  await supabaseAdmin.from("messages").delete().eq("chat_id", options.chatId);
  await supabaseAdmin.from("contact_requests").delete().eq("chat_id", options.chatId);
  const { error } = await supabaseAdmin.from("chats").delete().eq("id", options.chatId);
  if (error) throw new Error(error.message);

  if (linkedRequests && linkedRequests.length > 0) {
    await pruneDmNotesForDeletedRequests(linkedRequests).catch(() => {});
  }

  if (qrCodeId) {
    const { data: qr } = await supabaseAdmin
      .from("qr_codes")
      .select("id, kind, claim_limit, claims_used, locked, expires_at")
      .eq("id", qrCodeId)
      .maybeSingle();

    if (qr && (qr.kind ?? "note") === "note") {
      const { data: remainingChats } = await supabaseAdmin
        .from("chats")
        .select("id")
        .eq("qr_code_id", qrCodeId)
        .limit(1);

      const noChatsLeft = !remainingChats || remainingChats.length === 0;
      const shouldRemoveQr =
        Boolean(options.forceDeleteQr) ||
        (qr.claim_limit ?? 1) <= 1 ||
        (qr.claims_used ?? 0) >= (qr.claim_limit ?? 1) ||
        Boolean(qr.locked) ||
        wasPendingUnjoined ||
        isExpiredIso(qr.expires_at, Date.now()) ||
        noChatsLeft;

      if (shouldRemoveQr) {
        await deleteNoteQrOnly(qr.id);
      }
    }
  }

  if (options.pruneExpiredDevices && chatRow) {
    await cleanupExpiredAnonymousDevices({
      candidateDeviceIds: [chatRow.device_a, chatRow.device_b],
      candidateAnonTokens: [chatRow.anon_token_a, chatRow.anon_token_b],
      includeIdleDevices: false,
    }).catch(() => {});
  }
}

export async function cleanupQrNote(
  qrId: string,
  options?: { pruneExpiredDevices?: boolean },
) {
  const nowMs = Date.now();
  const { data: qrRow } = await supabaseAdmin
    .from("qr_codes")
    .select("id, owner_device_id, owner_anon_token")
    .eq("id", qrId)
    .maybeSingle();

  const { data: linkedChats } = await supabaseAdmin
    .from("chats")
    .select(
      "id, kind, device_a, device_b, anon_token_a, anon_token_b, participant_b_id, expires_at, last_activity_at",
    )
    .eq("qr_code_id", qrId);

  const deletableChats = (linkedChats ?? []).filter((c) => {
    const isPendingUnjoined =
      c.anon_token_b == null && c.device_b == null && c.participant_b_id == null;
    return isPendingUnjoined || isChatExpired(c, nowMs);
  });
  const hasLiveJoinedChats = (linkedChats ?? []).length > deletableChats.length;

  const chatIds = deletableChats.map((c) => c.id);
  const candidateDeviceIds: Array<string | null | undefined> = [];
  const candidateAnonTokens: Array<string | null | undefined> = [];
  if (!hasLiveJoinedChats) {
    candidateDeviceIds.push(qrRow?.owner_device_id);
    candidateAnonTokens.push(qrRow?.owner_anon_token);
  }
  for (const chat of deletableChats) {
    candidateDeviceIds.push(chat.device_a, chat.device_b);
    candidateAnonTokens.push(chat.anon_token_a, chat.anon_token_b);
  }

  if (chatIds.length > 0) {
    const { data: linkedRequests } = await supabaseAdmin
      .from("contact_requests")
      .select("id, from_device")
      .in("chat_id", chatIds);

    await supabaseAdmin.from("messages").delete().in("chat_id", chatIds);
    await supabaseAdmin.from("contact_requests").delete().in("chat_id", chatIds);
    await supabaseAdmin.from("chats").delete().in("id", chatIds);

    if (linkedRequests && linkedRequests.length > 0) {
      await pruneDmNotesForDeletedRequests(linkedRequests).catch(() => {});
    }
  }

  await deleteNoteQrOnly(qrId);

  if (options?.pruneExpiredDevices && (candidateDeviceIds.length > 0 || candidateAnonTokens.length > 0)) {
    await cleanupExpiredAnonymousDevices({
      candidateDeviceIds,
      candidateAnonTokens,
      includeIdleDevices: false,
    }).catch(() => {});
  }
}

export async function cleanupPoolArtifacts(
  spaceId: string,
  shortId?: string,
): Promise<{ checkedOutCount: number }> {
  let resolvedShortId = shortId;
  const { data: spaceRow } = await supabaseAdmin
    .from("spaces")
    .select("short_id, name")
    .eq("id", spaceId)
    .maybeSingle();
  if (!resolvedShortId) {
    resolvedShortId = spaceRow?.short_id ?? undefined;
  }
  const resolvedSpaceName = spaceRow?.name ?? undefined;

  // Capture all members currently checked into this space before deleting check-ins
  const { data: checkinRows } = await supabaseAdmin
    .from("pool_checkins")
    .select("device_id, user_id")
    .eq("space_id", spaceId);

  const affectedDeviceIds = new Set<string>();
  const affectedUserIds = new Set<string>();
  for (const row of checkinRows ?? []) {
    if (row.device_id) affectedDeviceIds.add(row.device_id);
    if (row.user_id) affectedUserIds.add(row.user_id);
  }
  const checkedOutCount = affectedUserIds.size || affectedDeviceIds.size;

  await supabaseAdmin.from("pool_checkins").delete().eq("space_id", spaceId);
  await supabaseAdmin.from("offer_redemptions").delete().eq("space_id", spaceId);
  await supabaseAdmin.from("space_offers").delete().eq("space_id", spaceId);
  const { error } = await supabaseAdmin.from("spaces").delete().eq("id", spaceId);
  if (error) throw new Error(error.message);

  // Strip the deleted shortId from affected members' stored device presence metadata
  if (resolvedShortId && resolvedShortId !== "open") {
    const { parseDevicePresence, serializeDevicePresence } = await import("./spaces");
    const targetDevices = new Map<string, string | null>();

    if (affectedDeviceIds.size > 0) {
      const { data: devsById } = await supabaseAdmin
        .from("devices")
        .select("id, label")
        .in("id", Array.from(affectedDeviceIds));
      for (const d of devsById ?? []) targetDevices.set(d.id, d.label);
    }

    if (affectedUserIds.size > 0) {
      const { data: devsByUser } = await supabaseAdmin
        .from("devices")
        .select("id, label")
        .in("user_id", Array.from(affectedUserIds));
      for (const d of devsByUser ?? []) targetDevices.set(d.id, d.label);
    }

    for (const [deviceId, rawLabel] of targetDevices.entries()) {
      const meta = parseDevicePresence(rawLabel);
      const hadActive = meta.activeSpaceIds?.includes(resolvedShortId) ?? false;
      const hadJoined = meta.joinedSpaceIds?.includes(resolvedShortId) ?? false;
      if (!hadActive && !hadJoined) continue;

      const nextActive = (meta.activeSpaceIds ?? []).filter((id) => id !== resolvedShortId);
      const nextJoined = (meta.joinedSpaceIds ?? ["open"]).filter((id) => id !== resolvedShortId);
      if (!nextJoined.includes("open")) nextJoined.unshift("open");

      await supabaseAdmin
        .from("devices")
        .update({
          label: serializeDevicePresence({
            ...meta,
            activeSpaceIds: nextActive,
            joinedSpaceIds: nextJoined,
          }),
        })
        .eq("id", deviceId);
    }

    if (affectedDeviceIds.size > 0 || affectedUserIds.size > 0) {
      const { broadcastInboxNotification } = await import("./realtime");
      const displaySpace = resolvedSpaceName || resolvedShortId;
      void broadcastInboxNotification({
        deviceIds: Array.from(affectedDeviceIds),
        userIds: Array.from(affectedUserIds),
        event: {
          id: `space-removed-${resolvedShortId}-${Date.now()}`,
          type: "space_removed",
          title: `${displaySpace} was closed by the host`,
          body: "You were automatically checked out of this Space.",
          url: "/spaces",
          createdAt: new Date().toISOString(),
          spaceId: resolvedShortId,
          spaceName: displaySpace,
        },
      }).catch(() => {});
    }
  }

  return { checkedOutCount };
}

async function cleanupExpiredChatsAndDevicesFallback(nowMs = Date.now()) {
  const nowIso = new Date(nowMs).toISOString();
  const staleContactIso = new Date(nowMs - THIRTY_DAYS_MS).toISOString();

  const candidateDeviceIds: Array<string | null | undefined> = [];
  const candidateAnonTokens: Array<string | null | undefined> = [];

  const { data: expiredTimedChats } = await supabaseAdmin
    .from("chats")
    .select("id, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_b_id")
    .lte("expires_at", nowIso)
    .limit(200);

  const { data: staleContactChats } = await supabaseAdmin
    .from("chats")
    .select("id, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_b_id")
    .eq("kind", "contact")
    .lt("last_activity_at", staleContactIso)
    .limit(200);

  const { data: orphanedPendingChats } = await supabaseAdmin
    .from("chats")
    .select("id, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_b_id")
    .eq("kind", "note")
    .is("expires_at", null)
    .is("qr_code_id", null)
    .is("anon_token_b", null)
    .is("device_b", null)
    .is("participant_b_id", null)
    .limit(200);

  const expiredById = new Map<string, NonNullable<typeof expiredTimedChats>[number]>();
  for (const c of expiredTimedChats ?? []) expiredById.set(c.id, c);
  for (const c of staleContactChats ?? []) expiredById.set(c.id, c);
  for (const c of orphanedPendingChats ?? []) expiredById.set(c.id, c);

  for (const chat of expiredById.values()) {
    candidateDeviceIds.push(chat.device_a, chat.device_b);
    candidateAnonTokens.push(chat.anon_token_a, chat.anon_token_b);
    await cleanupChatArtifacts({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined:
        chat.anon_token_b == null && chat.device_b == null && chat.participant_b_id == null,
      pruneExpiredDevices: false,
    }).catch(() => {});
  }

  const { data: expiredQrs } = await supabaseAdmin
    .from("qr_codes")
    .select("id, owner_device_id, owner_anon_token")
    .eq("kind", "note")
    .lte("expires_at", nowIso)
    .limit(200);

  for (const qr of expiredQrs ?? []) {
    candidateDeviceIds.push(qr.owner_device_id);
    candidateAnonTokens.push(qr.owner_anon_token);
    await cleanupQrNote(qr.id, { pruneExpiredDevices: false }).catch(() => {});
  }

  const { data: staleClaimedOrLockedQrs } = await supabaseAdmin
    .from("qr_codes")
    .select("id, claims_used, claim_limit, locked")
    .eq("kind", "note")
    .limit(500);

  for (const qr of staleClaimedOrLockedQrs ?? []) {
    if (qr.locked || (qr.claims_used ?? 0) >= (qr.claim_limit ?? 1)) {
      await deleteNoteQrOnly(qr.id).catch(() => {});
    }
  }

  await cleanupExpiredAnonymousDevices({
    candidateDeviceIds,
    candidateAnonTokens,
    includeIdleDevices: true,
    nowMs,
  });
}

export async function cleanupExpiredChatsAndDevices(nowMs = Date.now()): Promise<void> {
  const supabaseUrl =
    process.env.SUPABASE_URL ||
    process.env.NUXT_PUBLIC_SUPABASE_URL ||
    process.env.VITE_SUPABASE_URL;
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (
    supabaseUrl &&
    !supabaseUrl.includes("placeholder") &&
    serviceRoleKey &&
    !serviceRoleKey.includes("placeholder")
  ) {
    const { data, error } = await supabaseAdmin.rpc("purge_expired_data");
    const hasAnonymousDeviceCleanup =
      !error &&
      data != null &&
      typeof data === "object" &&
      "anonymous_devices" in (data as Record<string, unknown>);

    if (!hasAnonymousDeviceCleanup) {
      await cleanupExpiredChatsAndDevicesFallback(nowMs);
    }
  }
}

export async function maybeRunScheduledCleanup(force = false): Promise<void> {
  const now = Date.now();
  if (!force && now - lastCleanupAt < CLEANUP_INTERVAL_MS) {
    return;
  }
  if (inFlightCleanup) {
    return inFlightCleanup;
  }

  inFlightCleanup = (async () => {
    try {
      lastCleanupAt = Date.now();
      await cleanupExpiredChatsAndDevices(lastCleanupAt);
    } catch {
      // Non-critical background purge
    } finally {
      inFlightCleanup = null;
    }
  })();

  return inFlightCleanup;
}
