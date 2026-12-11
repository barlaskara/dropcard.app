import type { ChatMessageDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";

export const RECEIVER_ANON_REPLY_LIMIT = 4;
export const ANON_PREVIEW_LIMIT = RECEIVER_ANON_REPLY_LIMIT;
const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const SAFE_POSTGREST_VALUE = /^[a-zA-Z0-9._:-]{1,128}$/;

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
  title_a?: string | null;
  title_b?: string | null;
  qr_codes?: ChatQrMeta | null;
}

export type ChatMessageRecord = ChatMessageDto;

export function isSafeFilterValue(val: string | null | undefined): val is string {
  return typeof val === "string" && SAFE_POSTGREST_VALUE.test(val);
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
  chat: Pick<ChatSlots, "anon_token_b" | "device_b" | "participant_b_id">,
): boolean {
  return (
    chat.anon_token_b == null &&
    chat.device_b == null &&
    chat.participant_b_id == null
  );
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

export function isChatRecordExpired(
  chat: {
    kind?: string | null;
    expires_at?: string | null;
    last_activity_at?: string | null;
    anon_token_b?: string | null;
    device_b?: string | null;
    participant_b_id?: string | null;
    qr_codes?: Pick<ChatQrMeta, "expires_at"> | null;
  },
  nowMs = Date.now(),
): boolean {
  if (chat.expires_at) {
    const exp = Date.parse(chat.expires_at);
    if (Number.isFinite(exp) && exp <= nowMs) return true;
  }
  if (
    (chat.kind ?? "note") === "note" &&
    chat.expires_at == null &&
    chat.anon_token_b === null &&
    chat.device_b === null &&
    chat.participant_b_id === null &&
    chat.qr_codes?.expires_at
  ) {
    const qrExp = Date.parse(chat.qr_codes.expires_at);
    if (Number.isFinite(qrExp) && qrExp <= nowMs) return true;
  }
  if ((chat.kind ?? "note") === "contact" && chat.last_activity_at) {
    const last = Date.parse(chat.last_activity_at);
    if (Number.isFinite(last) && last <= nowMs - THIRTY_DAYS_MS) return true;
  }
  return false;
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
