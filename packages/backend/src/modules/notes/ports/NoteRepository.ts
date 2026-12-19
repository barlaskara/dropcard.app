import type { NoteChatRecord, NoteRecord } from "../domain/NotePolicy";

export interface CreateNoteRecordInput {
  short_id: string;
  label: string;
  message: string;
  claim_limit: number;
  owner_anon_token: string;
  owner_device_id: string | null;
  owner_id: string | null;
  doodle_hex: string | null;
  doodle_variants_hex: string[];
  lat: number | null;
  lng: number | null;
  radius_m: number | null;
  location_label: string | null;
  expires_at: string;
}

export interface CreateNoteChatInput {
  qr_code_id: string;
  anon_token_a: string;
  anon_token_b: string | null;
  device_a: string | null;
  device_b: string | null;
  participant_a_id: string | null;
  participant_b_id: string | null;
  bound_at?: string | null;
  expires_at: string | null;
}

export interface NoteRepository {
  findActiveDoodleNotes(nowIso: string, limit: number): Promise<NoteRecord[]>;
  existsByShortId(shortId: string): Promise<boolean>;
  findByShortIdVariants(variants: string[]): Promise<NoteRecord | null>;
  findByChatId(chatId: string): Promise<NoteRecord | null>;
  createNote(input: CreateNoteRecordInput): Promise<NoteRecord>;
  createNoteChat(input: CreateNoteChatInput): Promise<{ id: string } | null>;
  insertOpeningMessage(chatId: string, body: string): Promise<void>;
  findChatsForNote(noteId: string): Promise<NoteChatRecord[]>;
  bindPendingChatParticipant(input: {
    chatId: string;
    anonToken: string;
    deviceId: string | null;
    userId: string | null;
    boundAtIso?: string;
    expiresAtIso: string | null;
    lastActivityAtIso: string;
  }): Promise<boolean>;
  extendNoteExpiry(noteId: string, minExpiresAtIso: string): Promise<void>;
  deleteNote(noteId: string): Promise<void>;
  incrementClaimsUsed(noteId: string, nextClaimsUsed: number): Promise<void>;
  updateNoteMessage(noteId: string, message: string): Promise<void>;
  updateActiveChatOpeners(noteId: string, message: string, nowMs: number): Promise<void>;
  cleanupExpiredNote(noteId: string): Promise<void>;
  cleanupExpiredChat(
    chat: Pick<
      NoteChatRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void>;
}
