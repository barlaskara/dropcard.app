import type { ActorIdentity } from "../../../kernel/context";
import type { ChatMessageRecord, ChatRowRecord } from "../domain/ChatPolicy";

export interface ChatRepository {
  findCandidateChatsForActor(actor: ActorIdentity, nowIso: string): Promise<ChatRowRecord[]>;
  findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>>;
  findChatById(chatId: string): Promise<ChatRowRecord | null>;
  findMessagesForChat(chatId: string): Promise<ChatMessageRecord[]>;
  insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord>;
  touchChatActivity(chatId: string, nowIso: string): Promise<void>;
  cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void>;
}
