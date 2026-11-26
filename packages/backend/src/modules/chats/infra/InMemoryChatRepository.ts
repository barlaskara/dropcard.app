import type { ActorIdentity } from "../../../kernel/context";
import {
  resolveChatSlot,
  type ChatMessageRecord,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type { ChatRepository } from "../ports/ChatRepository";

export class InMemoryChatRepository implements ChatRepository {
  readonly chats = new Map<string, ChatRowRecord>();
  readonly messages: Array<ChatMessageRecord & { chat_id: string }> = [];
  readonly cleanedUpChatIds: string[] = [];
  private msgSeq = 1;

  seedChat(chat: ChatRowRecord): void {
    this.chats.set(chat.id, chat);
  }

  seedMessage(msg: ChatMessageRecord & { chat_id: string }): void {
    this.messages.push(msg);
  }

  async findCandidateChatsForActor(
    actor: ActorIdentity,
    nowIso: string,
  ): Promise<ChatRowRecord[]> {
    const nowMs = Date.parse(nowIso);
    return Array.from(this.chats.values())
      .filter((c) => {
        if (c.expires_at && Date.parse(c.expires_at) <= nowMs) return false;
        return (
          resolveChatSlot(c, actor) !== null ||
          (actor.anonToken &&
            (c.anon_token_a === actor.anonToken || c.anon_token_b === actor.anonToken)) ||
          (actor.deviceId && (c.device_a === actor.deviceId || c.device_b === actor.deviceId)) ||
          (actor.userId &&
            (c.participant_a_id === actor.userId || c.participant_b_id === actor.userId))
        );
      })
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  async findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>> {
    const set = new Set(chatIds);
    return this.messages
      .filter((m) => set.has(m.chat_id))
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at));
  }

  async findChatById(chatId: string): Promise<ChatRowRecord | null> {
    return this.chats.get(chatId) ?? null;
  }

  async findMessagesForChat(chatId: string): Promise<ChatMessageRecord[]> {
    return this.messages
      .filter((m) => m.chat_id === chatId)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map(({ id, sender_slot, body, created_at }) => ({
        id,
        sender_slot,
        body,
        created_at,
      }));
  }

  async insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord> {
    const msg: ChatMessageRecord & { chat_id: string } = {
      id: `msg-${this.msgSeq++}`,
      chat_id: chatId,
      sender_slot: senderSlot,
      body,
      created_at: new Date().toISOString(),
    };
    this.messages.push(msg);
    return {
      id: msg.id,
      sender_slot: msg.sender_slot,
      body: msg.body,
      created_at: msg.created_at,
    };
  }

  async touchChatActivity(chatId: string, nowIso: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (chat) chat.last_activity_at = nowIso;
  }

  async cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void> {
    this.cleanedUpChatIds.push(chat.id);
    this.chats.delete(chat.id);
  }
}
