import {
  isChatRecordExpired,
  type NoteChatRecord,
  type NoteRecord,
} from "../domain/NotePolicy";
import type {
  CreateNoteChatInput,
  CreateNoteRecordInput,
  NoteRepository,
} from "../ports/NoteRepository";

export interface InMemoryMessageRecord {
  id: string;
  chat_id: string;
  sender_slot: "a" | "b";
  body: string;
  created_at: string;
}

export class InMemoryNoteRepository implements NoteRepository {
  readonly notes = new Map<string, NoteRecord>();
  readonly chats = new Map<string, NoteChatRecord>();
  readonly messages: InMemoryMessageRecord[] = [];
  readonly cleanedUpNoteIds: string[] = [];
  readonly cleanedUpChatIds: string[] = [];

  private idSeq = 1;

  seedNote(note: NoteRecord): void {
    this.notes.set(note.id, note);
  }

  seedChat(chat: NoteChatRecord): void {
    this.chats.set(chat.id, chat);
  }

  async findActiveDoodleNotes(nowIso: string, limit: number): Promise<NoteRecord[]> {
    const nowMs = Date.parse(nowIso);
    return Array.from(this.notes.values())
      .filter(
        (n) =>
          n.doodle_hex != null &&
          !n.locked &&
          Date.parse(n.expires_at) > nowMs,
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .slice(0, limit);
  }

  async existsByShortId(shortId: string): Promise<boolean> {
    for (const n of this.notes.values()) {
      if (n.short_id === shortId) return true;
    }
    return false;
  }

  async findByShortIdVariants(variants: string[]): Promise<NoteRecord | null> {
    const set = new Set(variants);
    for (const n of this.notes.values()) {
      if (set.has(n.short_id)) return n;
    }
    return null;
  }

  async findByChatId(chatId: string): Promise<NoteRecord | null> {
    const chat = this.chats.get(chatId);
    if (!chat?.qr_code_id) return null;
    return this.notes.get(chat.qr_code_id) ?? null;
  }

  async createNote(input: CreateNoteRecordInput): Promise<NoteRecord> {
    const id = `note-${this.idSeq++}`;
    const nowIso = new Date().toISOString();
    const record: NoteRecord = {
      id,
      short_id: input.short_id,
      kind: "note",
      label: input.label,
      message: input.message,
      claim_limit: input.claim_limit,
      claims_used: 0,
      locked: false,
      expires_at: input.expires_at,
      created_at: nowIso,
      owner_anon_token: input.owner_anon_token,
      owner_device_id: input.owner_device_id,
      owner_id: input.owner_id,
      doodle_hex: input.doodle_hex,
      doodle_variants_hex: input.doodle_variants_hex,
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radius_m,
      location_label: input.location_label,
    };
    this.notes.set(id, record);
    return record;
  }

  async createNoteChat(input: CreateNoteChatInput): Promise<{ id: string } | null> {
    const id = `chat-${this.idSeq++}`;
    const nowIso = new Date().toISOString();
    this.chats.set(id, {
      id,
      kind: "note",
      qr_code_id: input.qr_code_id,
      anon_token_a: input.anon_token_a,
      anon_token_b: input.anon_token_b,
      device_a: input.device_a,
      device_b: input.device_b,
      participant_a_id: input.participant_a_id,
      participant_b_id: input.participant_b_id,
      bound_at: input.bound_at ?? null,
      expires_at: input.expires_at,
      last_activity_at: nowIso,
      created_at: nowIso,
    });
    return { id };
  }

  async insertOpeningMessage(chatId: string, body: string): Promise<void> {
    this.messages.push({
      id: `msg-${this.idSeq++}`,
      chat_id: chatId,
      sender_slot: "a",
      body,
      created_at: new Date().toISOString(),
    });
  }

  async findChatsForNote(noteId: string): Promise<NoteChatRecord[]> {
    return Array.from(this.chats.values()).filter((c) => c.qr_code_id === noteId);
  }

  async bindPendingChatParticipant(input: {
    chatId: string;
    anonToken: string;
    deviceId: string | null;
    userId: string | null;
    boundAtIso?: string;
    expiresAtIso: string | null;
    lastActivityAtIso: string;
  }): Promise<boolean> {
    const chat = this.chats.get(input.chatId);
    if (!chat) return false;
    if (chat.anon_token_b != null || chat.device_b != null || chat.participant_b_id != null) {
      return false;
    }
    chat.anon_token_b = input.anonToken;
    chat.device_b = input.deviceId;
    chat.participant_b_id = input.userId;
    chat.expires_at = input.expiresAtIso;
    chat.last_activity_at = input.lastActivityAtIso;
    chat.archived_a_at = null;
    chat.archived_b_at = null;
    if (input.boundAtIso) chat.bound_at = input.boundAtIso;
    return true;
  }

  async extendNoteExpiry(noteId: string, minExpiresAtIso: string): Promise<void> {
    const note = this.notes.get(noteId);
    if (!note) return;
    if (!note.expires_at || Date.parse(note.expires_at) < Date.parse(minExpiresAtIso)) {
      note.expires_at = minExpiresAtIso;
    }
  }

  async deleteNote(noteId: string): Promise<void> {
    this.notes.delete(noteId);
    for (const chat of this.chats.values()) {
      if (chat.qr_code_id === noteId) {
        chat.qr_code_id = null;
      }
    }
  }

  async incrementClaimsUsed(noteId: string, nextClaimsUsed: number): Promise<void> {
    const note = this.notes.get(noteId);
    if (note) note.claims_used = nextClaimsUsed;
  }

  async updateNoteMessage(noteId: string, message: string): Promise<void> {
    const note = this.notes.get(noteId);
    if (note) note.message = message;
  }

  async updateActiveChatOpeners(noteId: string, message: string, nowMs: number): Promise<void> {
    for (const c of this.chats.values()) {
      if (c.qr_code_id !== noteId || isChatRecordExpired(c, nowMs)) continue;
      const first = this.messages.find((m) => m.chat_id === c.id && m.sender_slot === "a");
      if (first) first.body = message;
    }
  }

  async cleanupExpiredNote(noteId: string): Promise<void> {
    this.cleanedUpNoteIds.push(noteId);
    this.notes.delete(noteId);
  }

  async cleanupExpiredChat(
    chat: Pick<
      NoteChatRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void> {
    this.cleanedUpChatIds.push(chat.id);
    this.chats.delete(chat.id);
  }
}
