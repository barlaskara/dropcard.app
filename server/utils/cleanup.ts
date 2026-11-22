import { supabaseAdmin } from "./supabase";
import { memoryStore } from "../../shared/supabase/mock-db";

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
const TWO_HOURS_MS = 2 * 60 * 60 * 1000;
const ONE_HOUR_MS = 60 * 60 * 1000;

let lastCleanupAt = 0;
let inFlightCleanup: Promise<void> | null = null;

function isExpiredIso(iso: string | null | undefined, thresholdMs: number): boolean {
  if (!iso) return false;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) && ts < thresholdMs;
}

export async function cleanupChatArtifacts(options: {
  chatId: string;
  qrCodeId?: string | null;
  wasPendingUnjoined?: boolean;
}) {
  let qrCodeId = options.qrCodeId ?? null;
  let wasPendingUnjoined = options.wasPendingUnjoined ?? false;

  if (qrCodeId === null) {
    const { data: chatRow } = await supabaseAdmin
      .from("chats")
      .select("qr_code_id, anon_token_b")
      .eq("id", options.chatId)
      .maybeSingle();
    if (chatRow) {
      qrCodeId = chatRow.qr_code_id;
      wasPendingUnjoined = chatRow.anon_token_b == null;
    }
  }

  await supabaseAdmin.from("messages").delete().eq("chat_id", options.chatId);
  await supabaseAdmin.from("contact_requests").delete().eq("chat_id", options.chatId);
  const { error } = await supabaseAdmin.from("chats").delete().eq("id", options.chatId);
  if (error) throw new Error(error.message);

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
}

export async function cleanupQrNote(qrId: string) {
  const { data: linkedChats } = await supabaseAdmin
    .from("chats")
    .select("id")
    .eq("qr_code_id", qrId);

  for (const chat of linkedChats ?? []) {
    await supabaseAdmin.from("messages").delete().eq("chat_id", chat.id);
    await supabaseAdmin.from("contact_requests").delete().eq("chat_id", chat.id);
  }

  await supabaseAdmin.from("chats").delete().eq("qr_code_id", qrId);
  await supabaseAdmin.from("qr_codes").delete().eq("id", qrId).eq("kind", "note");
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
          url: "/radar?tab=spaces",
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

  memoryStore.chats = (memoryStore.chats ?? []).filter((chat) => {
    const expired = isExpiredIso(chat.expires_at, nowMs);
    const staleContact =
      chat.kind === "contact" && isExpiredIso(chat.last_activity_at, nowMs - THIRTY_DAYS_MS);
    if (expired || staleContact) {
      deletedChatIds.add(chat.id);
      if (chat.qr_code_id) touchedQrIds.add(chat.qr_code_id);
      return false;
    }
    return true;
  });

  if (deletedChatIds.size > 0) {
    memoryStore.messages = (memoryStore.messages ?? []).filter(
      (m) => !deletedChatIds.has(m.chat_id),
    );
  }

  memoryStore.contact_requests = (memoryStore.contact_requests ?? []).filter((cr) => {
    if (cr.chat_id && deletedChatIds.has(cr.chat_id)) return false;
    if (cr.status !== "pending" && isExpiredIso(cr.updated_at, nowMs - THIRTY_DAYS_MS)) {
      return false;
    }
    if (cr.status === "pending" && isExpiredIso(cr.created_at, nowMs - THIRTY_DAYS_MS)) {
      return false;
    }
    return true;
  });

  const activeChatCountByQr = new Map<string, number>();
  for (const chat of memoryStore.chats ?? []) {
    if (chat.qr_code_id) {
      activeChatCountByQr.set(chat.qr_code_id, (activeChatCountByQr.get(chat.qr_code_id) ?? 0) + 1);
    }
  }

  memoryStore.qr_codes = (memoryStore.qr_codes ?? []).filter((qr) => {
    if ((qr.kind ?? "note") !== "note") return true;
    if (isExpiredIso(qr.expires_at, nowMs)) return false;
    const remainingChats = activeChatCountByQr.get(qr.id) ?? 0;
    if (qr.locked && remainingChats === 0) return false;
    if (
      touchedQrIds.has(qr.id) &&
      remainingChats === 0 &&
      ((qr.claim_limit ?? 1) <= 1 || (qr.claims_used ?? 0) >= (qr.claim_limit ?? 1))
    ) {
      return false;
    }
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
      cleanupMockStoreExpired(lastCleanupAt);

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
        await supabaseAdmin.rpc("purge_expired_data");
      }
    } catch {
      // Non-critical background purge
    } finally {
      inFlightCleanup = null;
    }
  })();

  return inFlightCleanup;
}
