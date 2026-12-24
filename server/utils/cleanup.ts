import { resolveChatRetentionConfig, toChatRetentionMs } from "@dropnote/contracts";
import { getDbPool, hasConfiguredDatabase } from "./db";

const CLEANUP_INTERVAL_MS = 5 * 60 * 1000;

function getRetention() {
  const cfg = resolveChatRetentionConfig(process.env);
  return { cfg, ms: toChatRetentionMs(cfg) };
}

let lastCleanupAt = 0;
let inFlightCleanup: Promise<void> | null = null;

function isExpiredIso(iso: string | Date | null | undefined, thresholdMs: number): boolean {
  if (!iso) return false;
  const ts = iso instanceof Date ? iso.getTime() : Date.parse(iso);
  return Number.isFinite(ts) && ts <= thresholdMs;
}

function toIsoOrNull(val: string | Date | null | undefined): string | null {
  if (val == null) return null;
  return val instanceof Date ? val.toISOString() : val;
}

export function getEffectiveChatActivityMs(
  chat: {
    last_activity_at?: string | null;
    created_at?: string | null;
    unarchived_a_at?: string | null;
    unarchived_b_at?: string | null;
  },
  slot: "a" | "b",
): number {
  const candidates = [
    chat.last_activity_at,
    chat.created_at,
    slot === "a" ? chat.unarchived_a_at : chat.unarchived_b_at,
  ];
  let best = Number.NEGATIVE_INFINITY;
  for (const iso of candidates) {
    if (!iso) continue;
    const ms = Date.parse(iso);
    if (Number.isFinite(ms) && ms > best) best = ms;
  }
  return best === Number.NEGATIVE_INFINITY ? Number.NaN : best;
}

function isAnonChatSlot(
  chat: {
    participant_a_id?: string | null;
    participant_b_id?: string | null;
    device_a?: string | null;
    device_b?: string | null;
    anon_token_a?: string | null;
    anon_token_b?: string | null;
  },
  slot: "a" | "b",
): boolean {
  const userId = slot === "a" ? chat.participant_a_id : chat.participant_b_id;
  if (userId != null) return false;
  const deviceId = slot === "a" ? chat.device_a : chat.device_b;
  const anonToken = slot === "a" ? chat.anon_token_a : chat.anon_token_b;
  return deviceId != null || anonToken != null;
}

export function isChatExpired(
  chat: {
    kind?: string | null;
    expires_at?: string | null;
    keep_a?: boolean | null;
    keep_b?: boolean | null;
    last_activity_at?: string | null;
    created_at?: string | null;
    left_a_at?: string | null;
    left_b_at?: string | null;
    unarchived_a_at?: string | null;
    unarchived_b_at?: string | null;
    anon_token_a?: string | null;
    anon_token_b?: string | null;
    device_a?: string | null;
    device_b?: string | null;
    participant_a_id?: string | null;
    participant_b_id?: string | null;
  },
  nowMs = Date.now(),
): boolean {
  const { ms } = getRetention();
  const isPending =
    (chat.kind ?? "note") === "note" &&
    chat.left_b_at == null &&
    chat.anon_token_b === null &&
    chat.device_b === null &&
    chat.participant_b_id === null;
  if (isPending) {
    const aMs = getEffectiveChatActivityMs(chat, "a");
    return Number.isFinite(aMs) && aMs <= nowMs - ms.pendingNoteDeleteMs;
  }

  const aLeft = chat.left_a_at != null;
  const bLeft = chat.left_b_at != null;
  if (aLeft && bLeft) return true;

  const anonCutoffMs = nowMs - ms.anonUserInactivityDeleteMs;
  const aMs = getEffectiveChatActivityMs(chat, "a");
  const bMs = getEffectiveChatActivityMs(chat, "b");
  const aAnonExpired =
    !aLeft && isAnonChatSlot(chat, "a") && Number.isFinite(aMs) && aMs <= anonCutoffMs;
  const bAnonExpired =
    !bLeft && isAnonChatSlot(chat, "b") && Number.isFinite(bMs) && bMs <= anonCutoffMs;
  return (aLeft || aAnonExpired) && (bLeft || bAnonExpired);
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
  const pool = getDbPool();
  const res = await pool.query(`SELECT id, label FROM public.devices WHERE id = ANY($1::uuid[])`, [
    Array.from(reqIdsByDevice.keys()),
  ]);

  for (const dev of res.rows as Array<{ id: string; label: string | null }>) {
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

    await pool.query(`UPDATE public.devices SET label = $2 WHERE id = $1::uuid`, [
      dev.id,
      serializeDevicePresence({ ...meta, dmNotes: nextDmNotes }),
    ]);
  }
}

/**
 * Deletes anonymous device accounts (`user_id IS NULL`) once all associated chats
 * have expired and been removed (delegating atomically to PostgreSQL RPC).
 */
export async function cleanupExpiredAnonymousDevices(options?: {
  candidateDeviceIds?: Array<string | null | undefined>;
  candidateAnonTokens?: Array<string | null | undefined>;
  includeIdleDevices?: boolean;
  nowMs?: number;
}): Promise<{ deletedDeviceIds: string[] }> {
  if (!hasConfiguredDatabase()) return { deletedDeviceIds: [] };
  const candidateDeviceIds = Array.from(
    new Set((options?.candidateDeviceIds ?? []).filter((id): id is string => Boolean(id))),
  );
  const candidateAnonTokens = Array.from(
    new Set((options?.candidateAnonTokens ?? []).filter((t): t is string => Boolean(t))),
  );
  const includeIdleDevices = options?.includeIdleDevices ?? true;
  const { cfg } = getRetention();

  await getDbPool().query(
    `SELECT public.cleanup_expired_anonymous_devices($1::uuid[], $2::text[], $3::boolean, $4::int)`,
    [
      candidateDeviceIds.length > 0 ? candidateDeviceIds : null,
      candidateAnonTokens.length > 0 ? candidateAnonTokens : null,
      includeIdleDevices,
      cfg.anonUserInactivityDeleteDays,
    ],
  );
  return { deletedDeviceIds: [] };
}

export async function deleteNoteQrOnly(qrCodeId: string): Promise<void> {
  await getDbPool().query(`DELETE FROM public.qr_codes WHERE id = $1::uuid AND kind = 'note'`, [
    qrCodeId,
  ]);
}

export async function cleanupChatArtifacts(options: {
  chatId: string;
  qrCodeId?: string | null;
  wasPendingUnjoined?: boolean;
  pruneExpiredDevices?: boolean;
  forceDeleteQr?: boolean;
}) {
  const pool = getDbPool();
  const chatRes = await pool.query(
    `SELECT id, qr_code_id, anon_token_a, anon_token_b, device_a, device_b,
            participant_a_id, participant_b_id
     FROM public.chats
     WHERE id = $1::uuid
     LIMIT 1`,
    [options.chatId],
  );
  const chatRow = chatRes.rows[0] as
    | {
        id: string;
        qr_code_id: string | null;
        anon_token_a: string | null;
        anon_token_b: string | null;
        device_a: string | null;
        device_b: string | null;
        participant_a_id: string | null;
        participant_b_id: string | null;
      }
    | undefined;

  const qrCodeId = options.qrCodeId ?? chatRow?.qr_code_id ?? null;
  const wasPendingUnjoined =
    options.wasPendingUnjoined ??
    Boolean(
      chatRow &&
        chatRow.anon_token_b == null &&
        chatRow.device_b == null &&
        chatRow.participant_b_id == null,
    );

  const reqRes = await pool.query(
    `SELECT id, from_device FROM public.contact_requests WHERE chat_id = $1::uuid`,
    [options.chatId],
  );
  const linkedRequests = reqRes.rows as Array<{ id: string; from_device: string | null }>;

  await pool.query(`DELETE FROM public.messages WHERE chat_id = $1::uuid`, [options.chatId]);
  await pool.query(`DELETE FROM public.contact_requests WHERE chat_id = $1::uuid`, [
    options.chatId,
  ]);
  await pool.query(`DELETE FROM public.chats WHERE id = $1::uuid`, [options.chatId]);

  if (linkedRequests.length > 0) {
    await pruneDmNotesForDeletedRequests(linkedRequests).catch(() => {});
  }

  if (qrCodeId) {
    const qrRes = await pool.query(
      `SELECT id, kind, claim_limit, claims_used, locked, expires_at
       FROM public.qr_codes
       WHERE id = $1::uuid
       LIMIT 1`,
      [qrCodeId],
    );
    const qr = qrRes.rows[0] as
      | {
          id: string;
          kind: string | null;
          claim_limit: number | null;
          claims_used: number | null;
          locked: boolean | null;
          expires_at: string | Date | null;
        }
      | undefined;

    if (qr && (qr.kind ?? "note") === "note") {
      const remRes = await pool.query(
        `SELECT id FROM public.chats WHERE qr_code_id = $1::uuid LIMIT 1`,
        [qrCodeId],
      );
      const noChatsLeft = remRes.rows.length === 0;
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
  const pool = getDbPool();
  const nowMs = Date.now();
  const qrRes = await pool.query(
    `SELECT id, owner_device_id, owner_anon_token FROM public.qr_codes WHERE id = $1::uuid LIMIT 1`,
    [qrId],
  );
  const qrRow = qrRes.rows[0] as
    | { id: string; owner_device_id: string | null; owner_anon_token: string | null }
    | undefined;

  const chatsRes = await pool.query(
    `SELECT id, kind, device_a, device_b, anon_token_a, anon_token_b, participant_b_id,
            keep_a, keep_b, left_a_at, left_b_at, unarchived_a_at, unarchived_b_at,
            created_at, expires_at, last_activity_at
     FROM public.chats
     WHERE qr_code_id = $1::uuid`,
    [qrId],
  );
  const linkedChats = chatsRes.rows as Array<Record<string, any>>;

  const deletableChats = linkedChats.filter((c) => {
    const isPendingUnjoined =
      c.anon_token_b == null && c.device_b == null && c.participant_b_id == null;
    const normalized = {
      ...c,
      left_a_at: toIsoOrNull(c.left_a_at),
      left_b_at: toIsoOrNull(c.left_b_at),
      unarchived_a_at: toIsoOrNull(c.unarchived_a_at),
      unarchived_b_at: toIsoOrNull(c.unarchived_b_at),
      created_at: toIsoOrNull(c.created_at),
      expires_at: toIsoOrNull(c.expires_at),
      last_activity_at: toIsoOrNull(c.last_activity_at),
    };
    return isPendingUnjoined || isChatExpired(normalized, nowMs);
  });
  const hasLiveJoinedChats = linkedChats.length > deletableChats.length;

  const chatIds = deletableChats.map((c) => String(c.id));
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
    const reqRes = await pool.query(
      `SELECT id, from_device FROM public.contact_requests WHERE chat_id = ANY($1::uuid[])`,
      [chatIds],
    );
    const linkedRequests = reqRes.rows as Array<{ id: string; from_device: string | null }>;

    await pool.query(`DELETE FROM public.messages WHERE chat_id = ANY($1::uuid[])`, [chatIds]);
    await pool.query(`DELETE FROM public.contact_requests WHERE chat_id = ANY($1::uuid[])`, [
      chatIds,
    ]);
    await pool.query(`DELETE FROM public.chats WHERE id = ANY($1::uuid[])`, [chatIds]);

    if (linkedRequests.length > 0) {
      await pruneDmNotesForDeletedRequests(linkedRequests).catch(() => {});
    }
  }

  await deleteNoteQrOnly(qrId);

  if (
    options?.pruneExpiredDevices &&
    (candidateDeviceIds.length > 0 || candidateAnonTokens.length > 0)
  ) {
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
  const pool = getDbPool();
  const spaceRes = await pool.query(
    `SELECT short_id, name FROM public.spaces WHERE id = $1::uuid LIMIT 1`,
    [spaceId],
  );
  const spaceRow = spaceRes.rows[0] as { short_id?: string; name?: string } | undefined;
  const resolvedShortId = shortId ?? spaceRow?.short_id ?? undefined;
  const resolvedSpaceName = spaceRow?.name ?? undefined;

  const checkinRes = await pool.query(
    `SELECT device_id, user_id FROM public.pool_checkins WHERE space_id = $1::uuid`,
    [spaceId],
  );
  const affectedDeviceIds = new Set<string>();
  const affectedUserIds = new Set<string>();
  for (const row of checkinRes.rows as Array<{ device_id: string | null; user_id: string | null }>) {
    if (row.device_id) affectedDeviceIds.add(row.device_id);
    if (row.user_id) affectedUserIds.add(row.user_id);
  }
  const checkedOutCount = affectedUserIds.size || affectedDeviceIds.size;

  await pool.query(`DELETE FROM public.pool_checkins WHERE space_id = $1::uuid`, [spaceId]);
  await pool.query(`DELETE FROM public.offer_redemptions WHERE space_id = $1::uuid`, [spaceId]);
  await pool.query(`DELETE FROM public.space_offers WHERE space_id = $1::uuid`, [spaceId]);
  await pool.query(`DELETE FROM public.spaces WHERE id = $1::uuid`, [spaceId]);

  if (resolvedShortId && resolvedShortId !== "open") {
    const { parseDevicePresence, serializeDevicePresence } = await import("./spaces");
    const targetDevices = new Map<string, string | null>();

    if (affectedDeviceIds.size > 0) {
      const devsById = await pool.query(
        `SELECT id, label FROM public.devices WHERE id = ANY($1::uuid[])`,
        [Array.from(affectedDeviceIds)],
      );
      for (const d of devsById.rows as Array<{ id: string; label: string | null }>) {
        targetDevices.set(d.id, d.label);
      }
    }

    if (affectedUserIds.size > 0) {
      const devsByUser = await pool.query(
        `SELECT id, label FROM public.devices WHERE user_id = ANY($1::uuid[])`,
        [Array.from(affectedUserIds)],
      );
      for (const d of devsByUser.rows as Array<{ id: string; label: string | null }>) {
        targetDevices.set(d.id, d.label);
      }
    }

    for (const [deviceId, rawLabel] of targetDevices.entries()) {
      const meta = parseDevicePresence(rawLabel);
      const hadActive = meta.activeSpaceIds?.includes(resolvedShortId) ?? false;
      const hadJoined = meta.joinedSpaceIds?.includes(resolvedShortId) ?? false;
      if (!hadActive && !hadJoined) continue;

      const nextActive = (meta.activeSpaceIds ?? []).filter((id) => id !== resolvedShortId);
      const nextJoined = (meta.joinedSpaceIds ?? ["open"]).filter((id) => id !== resolvedShortId);
      if (!nextJoined.includes("open")) nextJoined.unshift("open");

      await pool.query(`UPDATE public.devices SET label = $2 WHERE id = $1::uuid`, [
        deviceId,
        serializeDevicePresence({
          ...meta,
          activeSpaceIds: nextActive,
          joinedSpaceIds: nextJoined,
        }),
      ]);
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

export async function cleanupExpiredChatsAndDevices(_nowMs = Date.now()): Promise<void> {
  if (!hasConfiguredDatabase()) return;
  const { cfg } = getRetention();
  await getDbPool().query(`SELECT public.purge_expired_data($1::int, $2::int)`, [
    cfg.pendingNoteDeleteDays,
    cfg.anonUserInactivityDeleteDays,
  ]);
}

export async function maybeRunScheduledCleanup(force = false): Promise<void> {
  if (
    !force &&
    process.env.DISABLE_IN_REQUEST_CLEANUP?.trim().toLowerCase() === "true"
  ) {
    return;
  }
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
    } catch (err) {
      console.warn(
        "[cleanup] purge_expired_data failed:",
        err instanceof Error ? err.message : String(err),
      );
    } finally {
      inFlightCleanup = null;
    }
  })();

  return inFlightCleanup;
}
