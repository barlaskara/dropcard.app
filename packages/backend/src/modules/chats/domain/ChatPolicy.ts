import {
  DEFAULT_CHAT_RETENTION_CONFIG,
  toChatRetentionMs,
  type ChatMessageDto,
  type ChatRetentionConfig,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";

export type { ChatRetentionConfig };
export { DEFAULT_CHAT_RETENTION_CONFIG, toChatRetentionMs };

export const RECEIVER_ANON_REPLY_LIMIT = 4;
export const ANON_PREVIEW_LIMIT = RECEIVER_ANON_REPLY_LIMIT;
export const CHAT_ARCHIVE_INACTIVITY_MS = toChatRetentionMs(
  DEFAULT_CHAT_RETENTION_CONFIG,
).pendingNoteArchiveMs;
export const CHAT_DELETE_INACTIVITY_MS = toChatRetentionMs(
  DEFAULT_CHAT_RETENTION_CONFIG,
).pendingNoteDeleteMs;
const SAFE_IDENTIFIER_VALUE = /^[a-zA-Z0-9._:-]{1,128}$/;

export interface ChatSlots {
  device_a: string | null;
  device_b: string | null;
  anon_token_a: string | null;
  anon_token_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
}

export interface ChatQrMeta {
  message?: string | null;
  short_id?: string | null;
  label?: string | null;
  claim_limit?: number | null;
  claims_used?: number | null;
  doodle_hex?: string | null;
  radius_m?: number | null;
  location_label?: string | null;
  expires_at?: string | null;
}

export interface ChatRowRecord extends ChatSlots {
  id: string;
  kind: string | null;
  qr_code_id: string | null;
  keep_a?: boolean | null;
  keep_b?: boolean | null;
  bound_at: string | null;
  expires_at: string | null;
  last_activity_at: string;
  created_at: string;
  frozen_at?: string | null;
  frozen_reason?: string | null;
  left_a_at?: string | null;
  left_b_at?: string | null;
  archived_a_at?: string | null;
  archived_b_at?: string | null;
  unarchived_a_at?: string | null;
  unarchived_b_at?: string | null;
  title_a?: string | null;
  title_b?: string | null;
  last_read_a_at?: string | null;
  last_read_b_at?: string | null;
  qr_codes?: ChatQrMeta | null;
}

export type ChatMessageRecord = ChatMessageDto;

export function isSafeFilterValue(val: string | null | undefined): val is string {
  return typeof val === "string" && SAFE_IDENTIFIER_VALUE.test(val);
}

/**
 * Strict slot resolution invariant:
 * Once `participant_a_id` or `participant_b_id` is non-null, ONLY a matching
 * authenticated `actor.userId` grants access to that slot.
 */
export function resolveChatSlot(
  chat: Pick<
    ChatSlots,
    | "participant_a_id"
    | "participant_b_id"
    | "device_a"
    | "device_b"
    | "anon_token_a"
    | "anon_token_b"
  >,
  actor: Pick<ActorIdentity, "userId" | "deviceId" | "anonToken">,
): "a" | "b" | null {
  if (chat.participant_a_id != null) {
    if (actor.userId && chat.participant_a_id === actor.userId) return "a";
  } else {
    if (actor.deviceId && chat.device_a === actor.deviceId) return "a";
    if (actor.anonToken && chat.anon_token_a === actor.anonToken) return "a";
  }

  if (chat.participant_b_id != null) {
    if (actor.userId && chat.participant_b_id === actor.userId) return "b";
  } else {
    if (actor.deviceId && chat.device_b === actor.deviceId) return "b";
    if (actor.anonToken && chat.anon_token_b === actor.anonToken) return "b";
  }

  return null;
}

export function isChatPendingUnjoined(
  chat: Pick<ChatSlots, "anon_token_b" | "device_b" | "participant_b_id"> & {
    kind?: string | null;
    left_b_at?: string | null;
  },
): boolean {
  if ((chat.kind ?? "note") !== "note") return false;
  if (chat.left_b_at != null) return false;
  return (
    chat.anon_token_b == null &&
    chat.device_b == null &&
    chat.participant_b_id == null
  );
}

export function isSlotAnonymous(
  chat: Pick<
    ChatSlots,
    | "participant_a_id"
    | "participant_b_id"
    | "device_a"
    | "device_b"
    | "anon_token_a"
    | "anon_token_b"
  >,
  slot: "a" | "b",
): boolean {
  const userId = slot === "a" ? chat.participant_a_id : chat.participant_b_id;
  if (userId != null) return false;
  const deviceId = slot === "a" ? chat.device_a : chat.device_b;
  const anonToken = slot === "a" ? chat.anon_token_a : chat.anon_token_b;
  return deviceId != null || anonToken != null;
}

export function hasPeerAccountDeleted(
  chat: Pick<
    ChatSlots,
    | "participant_a_id"
    | "participant_b_id"
    | "device_a"
    | "device_b"
    | "anon_token_a"
    | "anon_token_b"
  > &
    Pick<ChatRowRecord, "left_a_at" | "left_b_at">,
  slot: "a" | "b",
): boolean {
  if (!hasPeerLeft(chat, slot)) return false;
  const peerSlot = slot === "a" ? "b" : "a";
  const peerUserId = peerSlot === "a" ? chat.participant_a_id : chat.participant_b_id;
  const peerDeviceId = peerSlot === "a" ? chat.device_a : chat.device_b;
  const peerAnonToken = peerSlot === "a" ? chat.anon_token_a : chat.anon_token_b;
  return peerUserId == null && peerDeviceId == null && peerAnonToken == null;
}

export function isChatFrozen(chat: Pick<ChatRowRecord, "frozen_at">): boolean {
  return chat.frozen_at != null;
}

export function hasSlotLeft(
  chat: Pick<ChatRowRecord, "left_a_at" | "left_b_at">,
  slot: "a" | "b",
): boolean {
  return (slot === "a" ? chat.left_a_at : chat.left_b_at) != null;
}

export function hasPeerLeft(
  chat: Pick<ChatRowRecord, "left_a_at" | "left_b_at">,
  slot: "a" | "b",
): boolean {
  return (slot === "a" ? chat.left_b_at : chat.left_a_at) != null;
}

export function getSlotCustomTitle(
  chat: Pick<ChatRowRecord, "title_a" | "title_b">,
  slot: "a" | "b",
): string | null {
  const raw = slot === "a" ? chat.title_a : chat.title_b;
  const trimmed = raw?.trim();
  return trimmed ? trimmed : null;
}

export function shouldHardDeleteOnLeave(
  chat: Pick<
    ChatRowRecord,
    "anon_token_b" | "device_b" | "participant_b_id" | "left_a_at" | "left_b_at"
  >,
  slot: "a" | "b",
): boolean {
  return isChatPendingUnjoined(chat) || hasPeerLeft(chat, slot);
}

/**
 * Note invite tokens (`qr_codes` with `kind = 'note'`) should be removed
 * immediately once the creator leaves, a 1-to-1 chat is left by either party,
 * a pending unjoined note is cancelled, or all claim slots are already used.
 * Multi-claim notes with open slots remaining stay alive if a receiver leaves.
 */
export function shouldDeleteNoteQrOnLeave(input: {
  slot: "a" | "b";
  claimLimit?: number | null;
  claimsUsed?: number | null;
  isPendingUnjoined: boolean;
}): boolean {
  if (input.isPendingUnjoined || input.slot === "a") return true;
  const limit = input.claimLimit ?? 1;
  const used = input.claimsUsed ?? 0;
  return limit <= 1 || used >= limit;
}

export function countAnonReceiverReplies(
  messages: ReadonlyArray<Pick<ChatMessageRecord, "sender_slot">>,
): number {
  let count = 0;
  for (const m of messages) {
    if (m.sender_slot === "b") count += 1;
  }
  return count;
}

export function isKeptForSlot(
  chat: { kind?: string | null; keep_a?: boolean | null; keep_b?: boolean | null },
  slot: "a" | "b",
): boolean {
  if ((chat.kind ?? "note") === "contact") return true;
  return slot === "a" ? Boolean(chat.keep_a) : Boolean(chat.keep_b);
}

export function getEffectiveActivityMs(
  chat: {
    last_activity_at?: string | null;
    created_at?: string | null;
    unarchived_a_at?: string | null;
    unarchived_b_at?: string | null;
  },
  slot: "a" | "b",
): number {
  const candidates: Array<string | null | undefined> = [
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

export function isSlotInactiveExpired(
  chat: {
    kind?: string | null;
    keep_a?: boolean | null;
    keep_b?: boolean | null;
    last_activity_at?: string | null;
    created_at?: string | null;
    unarchived_a_at?: string | null;
    unarchived_b_at?: string | null;
  },
  slot: "a" | "b",
  nowMs = Date.now(),
): boolean {
  if (isKeptForSlot(chat, slot)) return false;
  const effectiveMs = getEffectiveActivityMs(chat, slot);
  if (!Number.isFinite(effectiveMs)) return false;
  return effectiveMs <= nowMs - CHAT_DELETE_INACTIVITY_MS;
}

export interface SlotArchiveState {
  archived: boolean;
  auto_archived: boolean;
  archived_at: string | null;
  auto_delete_at: string | null;
}

export function computeSlotArchiveState(
  chat: {
    kind?: string | null;
    keep_a?: boolean | null;
    keep_b?: boolean | null;
    last_activity_at?: string | null;
    created_at?: string | null;
    left_a_at?: string | null;
    left_b_at?: string | null;
    archived_a_at?: string | null;
    archived_b_at?: string | null;
    unarchived_a_at?: string | null;
    unarchived_b_at?: string | null;
    participant_a_id?: string | null;
    participant_b_id?: string | null;
    device_a?: string | null;
    device_b?: string | null;
    anon_token_a?: string | null;
    anon_token_b?: string | null;
  },
  slot: "a" | "b",
  nowMs = Date.now(),
  config: ChatRetentionConfig = DEFAULT_CHAT_RETENTION_CONFIG,
): SlotArchiveState {
  const ms = toChatRetentionMs(config);
  const manualAt = (slot === "a" ? chat.archived_a_at : chat.archived_b_at) ?? null;
  const effectiveMs = getEffectiveActivityMs(chat, slot);

  // Pending unjoined DropCode/QR notes: auto-archive at 7d, delete at 30d total.
  const isPending =
    (chat.kind ?? "note") === "note" &&
    chat.left_b_at == null &&
    chat.anon_token_b === null &&
    chat.device_b === null &&
    chat.participant_b_id === null;

  if (isPending) {
    const autoArchiveThresholdMs = Number.isFinite(effectiveMs)
      ? effectiveMs + ms.pendingNoteArchiveMs
      : Number.NaN;
    const autoArchived =
      Number.isFinite(autoArchiveThresholdMs) && nowMs >= autoArchiveThresholdMs;
    const archived = Boolean(manualAt) || autoArchived;
    const archived_at =
      manualAt ?? (autoArchived ? new Date(autoArchiveThresholdMs).toISOString() : null);
    const auto_delete_at = Number.isFinite(effectiveMs)
      ? new Date(effectiveMs + ms.pendingNoteDeleteMs).toISOString()
      : null;

    return { archived, auto_archived: autoArchived, archived_at, auto_delete_at };
  }

  // Joined chats & contacts (WhatsApp-style): never auto-archived.
  // Anonymous users' own side still carries the 30d inactivity deletion timestamp.
  const isAnonSlot = isSlotAnonymous(
    {
      participant_a_id: chat.participant_a_id ?? null,
      participant_b_id: chat.participant_b_id ?? null,
      device_a: chat.device_a ?? null,
      device_b: chat.device_b ?? null,
      anon_token_a: chat.anon_token_a ?? null,
      anon_token_b: chat.anon_token_b ?? null,
    },
    slot,
  );
  const auto_delete_at =
    isAnonSlot && Number.isFinite(effectiveMs)
      ? new Date(effectiveMs + ms.anonUserInactivityDeleteMs).toISOString()
      : null;

  return {
    archived: Boolean(manualAt),
    auto_archived: false,
    archived_at: manualAt,
    auto_delete_at,
  };
}

export type ChatRetentionDecision =
  | "active"
  | "hard_delete"
  | { purgeAnonSlot: "a" | "b" };

export function evaluateChatRetention(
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
    qr_codes?: Pick<ChatQrMeta, "expires_at"> | null;
  },
  nowMs = Date.now(),
  config: ChatRetentionConfig = DEFAULT_CHAT_RETENTION_CONFIG,
): ChatRetentionDecision {
  const ms = toChatRetentionMs(config);

  const isPending =
    (chat.kind ?? "note") === "note" &&
    chat.left_b_at == null &&
    chat.anon_token_b === null &&
    chat.device_b === null &&
    chat.participant_b_id === null;

  if (isPending) {
    const aMs = getEffectiveActivityMs(chat, "a");
    if (Number.isFinite(aMs) && aMs <= nowMs - ms.pendingNoteDeleteMs) {
      return "hard_delete";
    }
    if (chat.qr_codes?.expires_at) {
      const qrExp = Date.parse(chat.qr_codes.expires_at);
      if (Number.isFinite(qrExp) && qrExp <= nowMs) return "hard_delete";
    }
    return "active";
  }

  // Joined chats & contacts: registered users are NEVER auto-deleted.
  // Anonymous users' slots (both `note` AND `contact`) purge after inactivity.
  const aLeft = chat.left_a_at != null;
  const bLeft = chat.left_b_at != null;
  if (aLeft && bLeft) return "hard_delete";

  const slots = {
    participant_a_id: chat.participant_a_id ?? null,
    participant_b_id: chat.participant_b_id ?? null,
    device_a: chat.device_a ?? null,
    device_b: chat.device_b ?? null,
    anon_token_a: chat.anon_token_a ?? null,
    anon_token_b: chat.anon_token_b ?? null,
  };

  const aMs = getEffectiveActivityMs(chat, "a");
  const bMs = getEffectiveActivityMs(chat, "b");
  const anonCutoffMs = nowMs - ms.anonUserInactivityDeleteMs;
  const aAnonExpired =
    !aLeft && isSlotAnonymous(slots, "a") && Number.isFinite(aMs) && aMs <= anonCutoffMs;
  const bAnonExpired =
    !bLeft && isSlotAnonymous(slots, "b") && Number.isFinite(bMs) && bMs <= anonCutoffMs;

  if ((aLeft || aAnonExpired) && (bLeft || bAnonExpired)) {
    return "hard_delete";
  }
  if (aAnonExpired) {
    return { purgeAnonSlot: "a" };
  }
  if (bAnonExpired) {
    return { purgeAnonSlot: "b" };
  }
  return "active";
}

export function isChatRecordExpired(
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
    qr_codes?: Pick<ChatQrMeta, "expires_at"> | null;
  },
  nowMs = Date.now(),
  config: ChatRetentionConfig = DEFAULT_CHAT_RETENTION_CONFIG,
): boolean {
  return evaluateChatRetention(chat, nowMs, config) === "hard_delete";
}

export function normalizeOpeningMessage(
  chatId: string,
  chatCreatedAt: string,
  openerText: string | null,
  dbMessages: ChatMessageRecord[],
): ChatMessageRecord[] {
  const hasOpenerInMessages =
    !openerText ||
    dbMessages.some((m) => m.sender_slot === "a" && m.body.trim() === openerText);

  if (hasOpenerInMessages) return dbMessages;
  return [
    {
      id: `opener-${chatId}`,
      sender_slot: "a",
      body: openerText,
      created_at: chatCreatedAt,
    },
    ...dbMessages,
  ];
}
