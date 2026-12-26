import type { ActorIdentity } from "../../../kernel/context";
import {
  resolveChatSlot,
  type ChatMessageRecord,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type {
  ChatMessageSummary,
  ChatRepository,
  PeerProfileSummary,
} from "../ports/ChatRepository";

export class InMemoryChatRepository implements ChatRepository {
  readonly chats = new Map<string, ChatRowRecord>();
  readonly messages: Array<ChatMessageRecord & { chat_id: string }> = [];
  readonly profiles = new Map<string, PeerProfileSummary>();
  readonly cleanedUpChatIds: string[] = [];
  readonly deletedQrCodeIds: string[] = [];
  private msgSeq = 1;

  seedProfile(
    userId: string,
    firstName: string | null,
    extra?: Partial<Omit<PeerProfileSummary, "first_name">>,
  ): void {
    const photoUrl = extra?.photo_url ?? null;
    this.profiles.set(userId, {
      first_name: firstName,
      avatar_mode: extra?.avatar_mode === "photo" && photoUrl ? "photo" : "cartoon",
      photo_url: photoUrl,
      avatar_seed: extra?.avatar_seed ?? null,
      avatar_config: extra?.avatar_config ?? null,
      anonymity: extra?.anonymity ?? null,
    });
  }

  seedChat(chat: ChatRowRecord): void {
    this.chats.set(chat.id, chat);
  }

  seedMessage(msg: ChatMessageRecord & { chat_id: string }): void {
    this.messages.push(msg);
  }

  async findCandidateChatsForActor(
    actor: ActorIdentity,
    _nowIso: string,
  ): Promise<ChatRowRecord[]> {
    return Array.from(this.chats.values())
      .filter((c) => {
        return (
          resolveChatSlot(c, actor) !== null ||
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

  async findChatMessageSummaries(chatIds: string[]): Promise<Map<string, ChatMessageSummary>> {
    const out = new Map<string, ChatMessageSummary>();
    const msgs = await this.findMessagesForChats(chatIds);
    for (const m of msgs) {
      let entry = out.get(m.chat_id);
      if (!entry) {
        entry = {
          chat_id: m.chat_id,
          message_count: 0,
          last_body: m.deleted_at ? "This message was deleted" : m.body,
          last_at: m.created_at,
          last_sender_slot: m.sender_slot,
          slot_a_ats: [],
          slot_b_ats: [],
        };
        out.set(m.chat_id, entry);
      }
      if (m.deleted_at) continue;
      entry.message_count += 1;
      if (m.sender_slot === "a" && entry.slot_a_ats.length < 20) {
        entry.slot_a_ats.push(m.created_at);
      } else if (m.sender_slot === "b" && entry.slot_b_ats.length < 20) {
        entry.slot_b_ats.push(m.created_at);
      }
    }
    return out;
  }

  async findPeerNames(userIds: string[]): Promise<Map<string, string | null>> {
    const out = new Map<string, string | null>();
    for (const id of userIds) {
      const profile = this.profiles.get(id);
      if (profile) {
        out.set(id, profile.first_name);
      }
    }
    return out;
  }

  async findPeerProfiles(userIds: string[]): Promise<Map<string, PeerProfileSummary>> {
    const out = new Map<string, PeerProfileSummary>();
    for (const id of userIds) {
      const profile = this.profiles.get(id);
      if (profile) {
        out.set(id, profile);
      }
    }
    return out;
  }

  async findChatById(chatId: string): Promise<ChatRowRecord | null> {
    return this.chats.get(chatId) ?? null;
  }

  async findMessagesForChat(
    chatId: string,
    options?: { limit?: number; beforeIso?: string },
  ): Promise<{ messages: ChatMessageRecord[]; hasMore: boolean }> {
    const beforeMs = options?.beforeIso ? Date.parse(options.beforeIso) : null;
    const sorted = this.messages
      .filter((m) => {
        if (m.chat_id !== chatId) return false;
        if (beforeMs != null && Number.isFinite(beforeMs)) {
          return Date.parse(m.created_at) < beforeMs;
        }
        return true;
      })
      .sort((a, b) => {
        const diff = Date.parse(a.created_at) - Date.parse(b.created_at);
        return diff !== 0 ? diff : a.id.localeCompare(b.id);
      });

    const limit = options?.limit;
    const hasMore = Boolean(limit && limit > 0 && sorted.length > limit);
    const sliced = limit && limit > 0 && hasMore ? sorted.slice(-limit) : sorted;

    return {
      messages: sliced.map(
        ({ id, sender_slot, body, created_at, edited_at, deleted_at, updated_at }) => ({
          id,
          sender_slot,
          body,
          created_at,
          edited_at: edited_at ?? null,
          deleted_at: deleted_at ?? null,
          updated_at: updated_at ?? deleted_at ?? edited_at ?? created_at,
        }),
      ),
      hasMore,
    };
  }

  async countMessagesBySlot(chatId: string, senderSlot: "a" | "b"): Promise<number> {
    let count = 0;
    for (const m of this.messages) {
      if (m.chat_id === chatId && m.sender_slot === senderSlot) count += 1;
    }
    return count;
  }

  async findMessagesAfter(chatId: string, sinceIso: string): Promise<ChatMessageRecord[]> {
    const sinceMs = Date.parse(sinceIso);
    return this.messages
      .filter(
        (m) =>
          m.chat_id === chatId &&
          Date.parse(m.updated_at ?? m.deleted_at ?? m.edited_at ?? m.created_at) > sinceMs,
      )
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map(({ id, sender_slot, body, created_at, edited_at, deleted_at, updated_at }) => ({
        id,
        sender_slot,
        body,
        created_at,
        edited_at: edited_at ?? null,
        deleted_at: deleted_at ?? null,
        updated_at: updated_at ?? deleted_at ?? edited_at ?? created_at,
      }));
  }

  async findMessageById(chatId: string, messageId: string): Promise<ChatMessageRecord | null> {
    const match = this.messages.find((m) => m.chat_id === chatId && m.id === messageId);
    if (!match) return null;
    return {
      id: match.id,
      sender_slot: match.sender_slot,
      body: match.body,
      created_at: match.created_at,
      edited_at: match.edited_at ?? null,
      deleted_at: match.deleted_at ?? null,
      updated_at: match.updated_at ?? match.deleted_at ?? match.edited_at ?? match.created_at,
    };
  }

  async insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord> {
    const nowIso = new Date().toISOString();
    const msg: ChatMessageRecord & { chat_id: string } = {
      id: `msg-${this.msgSeq++}`,
      chat_id: chatId,
      sender_slot: senderSlot,
      body,
      created_at: nowIso,
      edited_at: null,
      deleted_at: null,
      updated_at: nowIso,
    };
    this.messages.push(msg);
    return {
      id: msg.id,
      sender_slot: msg.sender_slot,
      body: msg.body,
      created_at: msg.created_at,
      edited_at: null,
      deleted_at: null,
      updated_at: nowIso,
    };
  }

  async updateMessageBody(
    chatId: string,
    messageId: string,
    body: string,
    editedAtIso: string,
  ): Promise<ChatMessageRecord> {
    const match = this.messages.find(
      (m) => m.chat_id === chatId && m.id === messageId && !m.deleted_at,
    );
    if (!match) throw new Error("Message not found.");
    match.body = body;
    match.edited_at = editedAtIso;
    match.updated_at = editedAtIso;
    return {
      id: match.id,
      sender_slot: match.sender_slot,
      body: match.body,
      created_at: match.created_at,
      edited_at: match.edited_at,
      deleted_at: match.deleted_at ?? null,
      updated_at: match.updated_at,
    };
  }

  async softDeleteMessage(
    chatId: string,
    messageId: string,
    deletedAtIso: string,
  ): Promise<ChatMessageRecord> {
    const match = this.messages.find((m) => m.chat_id === chatId && m.id === messageId);
    if (!match) throw new Error("Message not found.");
    match.body = "";
    match.deleted_at = deletedAtIso;
    match.updated_at = deletedAtIso;
    return {
      id: match.id,
      sender_slot: match.sender_slot,
      body: match.body,
      created_at: match.created_at,
      edited_at: match.edited_at ?? null,
      deleted_at: match.deleted_at,
      updated_at: match.updated_at,
    };
  }

  async touchChatActivity(chatId: string, nowIso: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (chat) {
      chat.last_activity_at = nowIso;
      chat.archived_a_at = null;
      chat.archived_b_at = null;
    }
  }

  async markSlotRead(chatId: string, slot: "a" | "b", readAtIso: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (!chat) return;
    const key = slot === "a" ? "last_read_a_at" : "last_read_b_at";
    const prev = chat[key] ? Date.parse(chat[key]!) : Number.NEGATIVE_INFINITY;
    const next = Date.parse(readAtIso);
    if (!Number.isFinite(next)) return;
    if (!Number.isFinite(prev) || next > prev) {
      chat[key] = new Date(next).toISOString();
    }
  }

  async markSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    const chat = this.chats.get(chatId);
    if (!chat) return;
    if (slot === "a") {
      chat.left_a_at = nowIso;
      chat.archived_a_at = null;
    } else {
      chat.left_b_at = nowIso;
      chat.archived_b_at = null;
    }
  }

  async purgeAnonymousSlot(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    for (let i = this.messages.length - 1; i >= 0; i -= 1) {
      const m = this.messages[i]!;
      if (m.chat_id === chatId && m.sender_slot === slot) {
        this.messages.splice(i, 1);
      }
    }
    const chat = this.chats.get(chatId);
    if (!chat) return;
    if (slot === "a") {
      chat.left_a_at = nowIso;
      chat.device_a = null;
      chat.keep_a = false;
      chat.archived_a_at = null;
    } else {
      chat.left_b_at = nowIso;
      chat.device_b = null;
      chat.keep_b = false;
      chat.archived_b_at = null;
    }
  }

  async updateSlotTitle(
    chatId: string,
    slot: "a" | "b",
    title: string | null,
  ): Promise<void> {
    const chat = this.chats.get(chatId);
    if (!chat) return;
    if (slot === "a") chat.title_a = title;
    else chat.title_b = title;
  }

  async updateSlotArchiveState(
    chatId: string,
    slot: "a" | "b",
    patch: { archivedAt: string | null; unarchivedAt?: string | null },
  ): Promise<void> {
    const chat = this.chats.get(chatId);
    if (!chat) return;
    if (slot === "a") {
      chat.archived_a_at = patch.archivedAt;
      if (patch.unarchivedAt !== undefined) chat.unarchived_a_at = patch.unarchivedAt;
    } else {
      chat.archived_b_at = patch.archivedAt;
      if (patch.unarchivedAt !== undefined) chat.unarchived_b_at = patch.unarchivedAt;
    }
  }

  async extendNoteQrExpiry(qrCodeId: string, minExpiresAtIso: string): Promise<void> {
    const minMs = Date.parse(minExpiresAtIso);
    for (const c of this.chats.values()) {
      if (c.qr_code_id === qrCodeId && c.qr_codes) {
        const curMs = c.qr_codes.expires_at ? Date.parse(c.qr_codes.expires_at) : 0;
        if (!curMs || curMs < minMs) {
          c.qr_codes = { ...c.qr_codes, expires_at: minExpiresAtIso };
        }
      }
    }
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    this.deletedQrCodeIds.push(qrCodeId);
    for (const c of this.chats.values()) {
      if (c.qr_code_id === qrCodeId) {
        c.qr_code_id = null;
      }
    }
  }

  async cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "device_b" | "participant_b_id"
    > & { forceDeleteQr?: boolean },
  ): Promise<void> {
    this.cleanedUpChatIds.push(chat.id);
    this.chats.delete(chat.id);
    if (chat.forceDeleteQr && chat.qr_code_id) {
      await this.deleteNoteQr(chat.qr_code_id);
    }
  }
}
