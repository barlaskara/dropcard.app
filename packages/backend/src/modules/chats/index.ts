export { ChatService, type ChatServiceDeps } from "./application/ChatService";
export type { ChatRepository } from "./ports/ChatRepository";
export {
  SupabaseChatRepository,
  type SupabaseChatRepositoryDeps,
} from "./infra/SupabaseChatRepository";
export { InMemoryChatRepository } from "./infra/InMemoryChatRepository";
export {
  ANON_PREVIEW_LIMIT,
  CHAT_ARCHIVE_INACTIVITY_MS,
  CHAT_DELETE_INACTIVITY_MS,
  RECEIVER_ANON_REPLY_LIMIT,
  computeSlotArchiveState,
  countAnonReceiverReplies,
  evaluateChatRetention,
  getEffectiveActivityMs,
  getSlotCustomTitle,
  hasPeerLeft,
  hasSlotLeft,
  isChatFrozen,
  isChatPendingUnjoined,
  isChatRecordExpired,
  isKeptForSlot,
  isSafeFilterValue,
  isSlotInactiveExpired,
  normalizeOpeningMessage,
  resolveChatSlot,
  shouldDeleteNoteQrOnLeave,
  shouldHardDeleteOnLeave,
  type ChatMessageRecord,
  type ChatQrMeta,
  type ChatRetentionDecision,
  type ChatRowRecord,
  type ChatSlots,
  type SlotArchiveState,
} from "./domain/ChatPolicy";
