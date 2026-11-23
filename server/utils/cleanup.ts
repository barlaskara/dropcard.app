import { supabaseAdmin } from "./supabase";
import { memoryStore } from "../../shared/supabase/mock-db";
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

  // Clean dependent tables explicitly as well so both SQL (FK cascade) and mock-db remain consistent.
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

  const candidates = new Map<string, { id: string; legacy_anon_token: string | null }>();

  if (candidateDeviceIds.length > 0) {
    const { data: devsById } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .in("id", candidateDeviceIds)
      .is("user_id", null);
    for (const d of devsById ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, { id: d.id, legacy_anon_token: d.legacy_anon_token ?? null });
      }
    }
  }

  if (candidateAnonTokens.length > 0) {
    const { data: devsByToken } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .in("legacy_anon_token", candidateAnonTokens)
      .is("user_id", null);
    for (const d of devsByToken ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, { id: d.id, legacy_anon_token: d.legacy_anon_token ?? null });
      }
    }
  }

  if (includeIdleDevices) {
    const idleCutoffIso = new Date(nowMs - FORTY_EIGHT_HOURS_MS).toISOString();
    const { data: idleDevs } = await supabaseAdmin
      .from("devices")
      .select("id, user_id, legacy_anon_token")
      .is("user_id", null)
      .lt("last_seen_at", idleCutoffIso)
      .limit(200);
    for (const d of idleDevs ?? []) {
      if (d.user_id == null) {
        candidates.set(d.id, { id: d.id, legacy_anon_token: d.legacy_anon_token ?? null });
      }
    }
  }

  const deletedDeviceIds: string[] = [];

  for (const dev of candidates.values()) {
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

    // 3. Ensure no hosted spaces remain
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

export async function cleanupChatArtifacts(options: {
  chatId: string;
  qrCodeId?: string | null;
  wasPendingUnjoined?: boolean;
  pruneExpiredDevices?: boolean;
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
        noChatsLeft &&
        ((qr.claim_limit ?? 1) <= 1 ||
          (qr.claims_used ?? 0) >= (qr.claim_limit ?? 1) ||
          Boolean(qr.locked) ||
          wasPendingUnjoined ||
          isExpiredIso(qr.expires_at, Date.now()));

      if (shouldRemoveQr) {
        await supabaseAdmin.from("qr_codes").delete().eq("id", qr.id);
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
  const { data: qrRow } = await supabaseAdmin
    .from("qr_codes")
    .select("id, owner_device_id, owner_anon_token")
    .eq("id", qrId)
    .maybeSingle();

  const { data: linkedChats } = await supabaseAdmin
    .from("chats")
    .select("id, device_a, device_b, anon_token_a, anon_token_b")
    .eq("qr_code_id", qrId);

  const chatIds = (linkedChats ?? []).map((c) => c.id);
  const candidateDeviceIds: Array<string | null | undefined> = [qrRow?.owner_device_id];
  const candidateAnonTokens: Array<string | null | undefined> = [qrRow?.owner_anon_token];
  for (const chat of linkedChats ?? []) {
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

    if (linkedRequests && linkedRequests.length > 0) {
      await pruneDmNotesForDeletedRequests(linkedRequests).catch(() => {});
    }
  }

  await supabaseAdmin.from("chats").delete().eq("qr_code_id", qrId);
  await supabaseAdmin.from("qr_codes").delete().eq("id", qrId).eq("kind", "note");

  if (options?.pruneExpiredDevices) {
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

export function cleanupMockStoreExpired(nowMs = Date.now()) {
  const deletedChatIds = new Set<string>();
  const touchedQrIds = new Set<string>();
  const candidateDeviceIds = new Set<string>();
  const candidateAnonTokens = new Set<string>();

  memoryStore.chats = (memoryStore.chats ?? []).filter((chat) => {
    if (isChatExpired(chat, nowMs)) {
      deletedChatIds.add(chat.id);
      if (chat.qr_code_id) touchedQrIds.add(chat.qr_code_id);
      if (chat.device_a) candidateDeviceIds.add(chat.device_a);
      if (chat.device_b) candidateDeviceIds.add(chat.device_b);
      if (chat.anon_token_a) candidateAnonTokens.add(chat.anon_token_a);
      if (chat.anon_token_b) candidateAnonTokens.add(chat.anon_token_b);
      return false;
    }
    return true;
  });

  // Remove messages belonging to deleted chats as well as any orphaned messages
  const liveChatIds = new Set((memoryStore.chats ?? []).map((c) => c.id));
  memoryStore.messages = (memoryStore.messages ?? []).filter(
    (m) => !deletedChatIds.has(m.chat_id) && liveChatIds.has(m.chat_id),
  );

  const deletedRequestIdsByDevice = new Map<string, Set<string>>();
  memoryStore.contact_requests = (memoryStore.contact_requests ?? []).filter((cr) => {
    const orphanedChat = cr.chat_id != null && (deletedChatIds.has(cr.chat_id) || !liveChatIds.has(cr.chat_id));
    const staleHandled = cr.status !== "pending" && isExpiredIso(cr.updated_at, nowMs - THIRTY_DAYS_MS);
    const stalePending = cr.status === "pending" && isExpiredIso(cr.created_at, nowMs - THIRTY_DAYS_MS);
    const orphanedAccepted =
      cr.status === "accepted" && cr.chat_id == null && isExpiredIso(cr.updated_at, nowMs - TWENTY_FOUR_HOURS_MS);
    if (orphanedChat || staleHandled || stalePending || orphanedAccepted) {
      if (cr.from_device && cr.id) {
        let set = deletedRequestIdsByDevice.get(cr.from_device);
        if (!set) {
          set = new Set<string>();
          deletedRequestIdsByDevice.set(cr.from_device, set);
        }
        set.add(cr.id);
      }
      return false;
    }
    return true;
  });

  if (deletedRequestIdsByDevice.size > 0) {
    for (const dev of memoryStore.devices ?? []) {
      const removeIds = deletedRequestIdsByDevice.get(dev.id);
      if (!removeIds || typeof dev.label !== "string") continue;
      try {
        const parsed = JSON.parse(dev.label);
        if (parsed && parsed.mb_p === 1 && parsed.dmNotes && typeof parsed.dmNotes === "object") {
          let changed = false;
          for (const reqId of removeIds) {
            if (reqId in parsed.dmNotes) {
              delete parsed.dmNotes[reqId];
              changed = true;
            }
          }
          if (changed) {
            if (Object.keys(parsed.dmNotes).length === 0) {
              delete parsed.dmNotes;
            }
            dev.label = JSON.stringify(parsed);
          }
        }
      } catch {
        // plain label string
      }
    }
  }

  const activeChatCountByQr = new Map<string, number>();
  for (const chat of memoryStore.chats ?? []) {
    if (chat.qr_code_id) {
      activeChatCountByQr.set(chat.qr_code_id, (activeChatCountByQr.get(chat.qr_code_id) ?? 0) + 1);
    }
  }

  memoryStore.qr_codes = (memoryStore.qr_codes ?? []).filter((qr) => {
    if ((qr.kind ?? "note") !== "note") return true;
    const remainingChats = activeChatCountByQr.get(qr.id) ?? 0;
    const expired = isExpiredIso(qr.expires_at, nowMs);
    const lockedOrExhaustedOrphan =
      remainingChats === 0 && (Boolean(qr.locked) || (qr.claims_used ?? 0) >= (qr.claim_limit ?? 1));
    const singleUseTouched =
      touchedQrIds.has(qr.id) && remainingChats === 0 && (qr.claim_limit ?? 1) <= 1;

    if (expired || lockedOrExhaustedOrphan || singleUseTouched) {
      if (qr.owner_device_id) candidateDeviceIds.add(qr.owner_device_id);
      if (qr.owner_anon_token) candidateAnonTokens.add(qr.owner_anon_token);
      return false;
    }
    return true;
  });

  memoryStore.pairing_codes = (memoryStore.pairing_codes ?? []).filter((pc) => {
    if (isExpiredIso(pc.expires_at, nowMs)) return false;
    if (pc.claimed_at && isExpiredIso(pc.claimed_at, nowMs - TWENTY_FOUR_HOURS_MS)) return false;
    return true;
  });

  memoryStore.device_challenges = (memoryStore.device_challenges ?? []).filter((dc) => {
    if (isExpiredIso(dc.expires_at, nowMs)) return false;
    if (dc.used_at && isExpiredIso(dc.created_at, nowMs - ONE_HOUR_MS)) return false;
    return true;
  });

  const deletedSpaceIds = new Set<string>();
  memoryStore.spaces = (memoryStore.spaces ?? []).filter((s) => {
    if (s.short_id === "open") return true;
    const ended = isExpiredIso(s.ends_at, nowMs - ONE_HOUR_MS);
    const archived = s.active === false && isExpiredIso(s.updated_at, nowMs - SEVEN_DAYS_MS);
    if (ended || archived) {
      deletedSpaceIds.add(s.id);
      return false;
    }
    return true;
  });

  if (deletedSpaceIds.size > 0) {
    memoryStore.space_offers = (memoryStore.space_offers ?? []).filter(
      (o) => !deletedSpaceIds.has(o.space_id),
    );
    memoryStore.offer_redemptions = (memoryStore.offer_redemptions ?? []).filter(
      (r) => !deletedSpaceIds.has(r.space_id),
    );
  }

  memoryStore.pool_checkins = (memoryStore.pool_checkins ?? []).filter((pc) => {
    if (deletedSpaceIds.has(pc.space_id)) return false;
    if (isExpiredIso(pc.last_seen_at, nowMs - TWO_HOURS_MS)) return false;
    return true;
  });

  memoryStore.push_subscriptions = (memoryStore.push_subscriptions ?? []).filter(
    (ps) => Boolean(ps.device_id || ps.user_id),
  );

  // Delete anonymous devices (`user_id == null`) once all of their associated chats have expired/been removed
  const deletedDeviceIds = new Set<string>();
  const deletedAnonTokens = new Set<string>();

  memoryStore.devices = (memoryStore.devices ?? []).filter((dev) => {
    if (dev.user_id != null) return true;

    const isCandidate =
      candidateDeviceIds.has(dev.id) ||
      (dev.legacy_anon_token != null && candidateAnonTokens.has(dev.legacy_anon_token)) ||
      isExpiredIso(dev.last_seen_at, nowMs - FORTY_EIGHT_HOURS_MS);
    if (!isCandidate) return true;

    const hasChat = (memoryStore.chats ?? []).some(
      (c) =>
        c.device_a === dev.id ||
        c.device_b === dev.id ||
        (dev.legacy_anon_token != null &&
          (c.anon_token_a === dev.legacy_anon_token || c.anon_token_b === dev.legacy_anon_token)),
    );
    if (hasChat) return true;

    const hasActiveNote = (memoryStore.qr_codes ?? []).some(
      (q) =>
        (q.kind ?? "note") === "note" &&
        !isExpiredIso(q.expires_at, nowMs) &&
        (q.owner_device_id === dev.id ||
          (dev.legacy_anon_token != null && q.owner_anon_token === dev.legacy_anon_token)),
    );
    if (hasActiveNote) return true;

    const hasSpace = (memoryStore.spaces ?? []).some((s) => s.host_device_id === dev.id);
    if (hasSpace) return true;

    const hasPendingReq = (memoryStore.contact_requests ?? []).some(
      (cr) => cr.status === "pending" && (cr.from_device === dev.id || cr.to_device === dev.id),
    );
    if (hasPendingReq) return true;

    deletedDeviceIds.add(dev.id);
    if (dev.legacy_anon_token) deletedAnonTokens.add(dev.legacy_anon_token);
    return false;
  });

  if (deletedDeviceIds.size > 0) {
    memoryStore.device_challenges = (memoryStore.device_challenges ?? []).filter(
      (dc) => !deletedDeviceIds.has(dc.device_id),
    );
    memoryStore.pairing_codes = (memoryStore.pairing_codes ?? []).filter(
      (pc) => !deletedDeviceIds.has(pc.source_device),
    );
    for (const pc of memoryStore.pairing_codes ?? []) {
      if (pc.claimed_by_device && deletedDeviceIds.has(pc.claimed_by_device)) {
        pc.claimed_by_device = null;
      }
    }
    memoryStore.pool_checkins = (memoryStore.pool_checkins ?? []).filter(
      (pc) => !pc.device_id || !deletedDeviceIds.has(pc.device_id),
    );
    memoryStore.push_subscriptions = (memoryStore.push_subscriptions ?? []).filter(
      (ps) => !ps.device_id || !deletedDeviceIds.has(ps.device_id),
    );
    memoryStore.contact_requests = (memoryStore.contact_requests ?? []).filter(
      (cr) => !deletedDeviceIds.has(cr.from_device) && !deletedDeviceIds.has(cr.to_device),
    );
    for (const red of memoryStore.offer_redemptions ?? []) {
      if (red.redeemed_by_device && deletedDeviceIds.has(red.redeemed_by_device)) {
        red.redeemed_by_device = null;
      }
    }
    memoryStore.qr_codes = (memoryStore.qr_codes ?? []).filter((q) => {
      if (q.owner_id != null) return true;
      if (q.owner_device_id && deletedDeviceIds.has(q.owner_device_id)) return false;
      if (q.owner_device_id == null && q.owner_anon_token && deletedAnonTokens.has(q.owner_anon_token)) {
        return false;
      }
      return true;
    });
  }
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

  const expiredById = new Map<string, NonNullable<typeof expiredTimedChats>[number]>();
  for (const c of expiredTimedChats ?? []) expiredById.set(c.id, c);
  for (const c of staleContactChats ?? []) expiredById.set(c.id, c);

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

  await cleanupExpiredAnonymousDevices({
    candidateDeviceIds,
    candidateAnonTokens,
    includeIdleDevices: true,
    nowMs,
  });
}

export async function cleanupExpiredChatsAndDevices(nowMs = Date.now()): Promise<void> {
  cleanupMockStoreExpired(nowMs);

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
