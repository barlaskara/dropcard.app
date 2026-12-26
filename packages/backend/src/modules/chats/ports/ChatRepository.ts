import type { AvatarConfigDto, AvatarModeDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import type { ChatMessageRecord, ChatRowRecord } from "../domain/ChatPolicy";

export interface PeerProfileSummary {
  first_name: string | null;
  avatar_mode: AvatarModeDto;
  photo_url: string | null;
  avatar_seed: string | null;
  avatar_config: AvatarConfigDto | null;
  anonymity: number | null;
}

export interface ChatMessageSummary {
  chat_id: string;
  message_count: number;
  last_body: string | null;
  last_at: string | null;
  last_sender_slot: string | null;
  slot_a_ats: string[];
  slot_b_ats: string[];
}

export interface ChatRepository {
  findCandidateChatsForActor(actor: ActorIdentity, nowIso: string): Promise<ChatRowRecord[]>;
  findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>>;
  findChatMessageSummaries(chatIds: string[]): Promise<Map<string, ChatMessageSummary>>;
  findPeerNames(userIds: string[]): Promise<Map<string, string | null>>;
  findPeerProfiles(userIds: string[]): Promise<Map<string, PeerProfileSummary>>;
  findChatById(chatId: string): Promise<ChatRowRecord | null>;
  findMessagesForChat(
    chatId: string,
    options?: { limit?: number; beforeIso?: string },
  ): Promise<{ messages: ChatMessageRecord[]; hasMore: boolean }>;
  countMessagesBySlot(chatId: string, senderSlot: "a" | "b"): Promise<number>;
  findMessagesAfter(chatId: string, sinceIso: string): Promise<ChatMessageRecord[]>;
  findMessageById(chatId: string, messageId: string): Promise<ChatMessageRecord | null>;
  insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord>;
  updateMessageBody(
    chatId: string,
    messageId: string,
    body: string,
    editedAtIso: string,
  ): Promise<ChatMessageRecord>;
  softDeleteMessage(
    chatId: string,
    messageId: string,
    deletedAtIso: string,
  ): Promise<ChatMessageRecord>;
  touchChatActivity(chatId: string, nowIso: string): Promise<void>;
  markSlotRead(chatId: string, slot: "a" | "b", readAtIso: string): Promise<void>;
  markSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void>;
  purgeAnonymousSlot(chatId: string, slot: "a" | "b", nowIso: string): Promise<void>;
  updateSlotTitle(chatId: string, slot: "a" | "b", title: string | null): Promise<void>;
  updateSlotArchiveState(
    chatId: string,
    slot: "a" | "b",
    patch: { archivedAt: string | null; unarchivedAt?: string | null },
  ): Promise<void>;
  extendNoteQrExpiry(qrCodeId: string, minExpiresAtIso: string): Promise<void>;
  deleteNoteQr(qrCodeId: string): Promise<void>;
  cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "device_b" | "participant_b_id"
    > & { forceDeleteQr?: boolean },
  ): Promise<void>;
}
