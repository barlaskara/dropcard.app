import { ConflictError, InternalError } from "../../../kernel/errors";
import {
  isChatRecordExpired,
  isChatPendingUnjoined,
  type NoteChatRecord,
  type NoteRecord,
} from "../domain/NotePolicy";
import type {
  CreateNoteChatInput,
  CreateNoteRecordInput,
  NoteRepository,
} from "../ports/NoteRepository";

export interface SupabaseNoteRepositoryDeps {
  supabase: any;
  cleanupExpiredNote: (noteId: string) => Promise<void>;
  cleanupExpiredChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
  }) => Promise<void>;
}

export class SupabaseNoteRepository implements NoteRepository {
  constructor(private readonly deps: SupabaseNoteRepositoryDeps) {}

  async findActiveDoodleNotes(nowIso: string, limit: number): Promise<NoteRecord[]> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select(
        "id, short_id, kind, label, message, claim_limit, claims_used, locked, expires_at, created_at, owner_anon_token, owner_device_id, owner_id, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label",
      )
      .not("doodle_hex", "is", null)
      .eq("locked", false)
      .gt("expires_at", nowIso)
      .order("created_at", { ascending: false })
      .limit(limit);
    return (data ?? []) as NoteRecord[];
  }

  async existsByShortId(shortId: string): Promise<boolean> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select("id")
      .eq("short_id", shortId)
      .maybeSingle();
    return Boolean(data);
  }

  async findByShortIdVariants(variants: string[]): Promise<NoteRecord | null> {
    const { data } = await this.deps.supabase
      .from("qr_codes")
      .select("*")
      .in("short_id", variants)
      .maybeSingle();
    return (data ?? null) as NoteRecord | null;
  }

  async findByChatId(chatId: string): Promise<NoteRecord | null> {
    const { data: chat } = await this.deps.supabase
      .from("chats")
      .select("qr_code_id")
      .eq("id", chatId)
      .maybeSingle();
    if (!chat?.qr_code_id) return null;

    const { data: qr } = await this.deps.supabase
      .from("qr_codes")
      .select("*")
      .eq("id", chat.qr_code_id)
      .maybeSingle();
    return (qr ?? null) as NoteRecord | null;
  }

  async createNote(input: CreateNoteRecordInput): Promise<NoteRecord> {
    const { data: row, error } = await this.deps.supabase
      .from("qr_codes")
      .insert(input)
      .select(
        "id, short_id, kind, label, message, claim_limit, claims_used, locked, expires_at, created_at, owner_anon_token, owner_device_id, owner_id, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label",
      )
      .single();

    if (error?.code === "23505") {
      throw new ConflictError("Short code collision.");
    }
    if (error || !row) {
      throw new InternalError("Failed to create note.");
    }
    return row as NoteRecord;
  }

  async createNoteChat(input: CreateNoteChatInput): Promise<{ id: string } | null> {
    const { data } = await this.deps.supabase
      .from("chats")
      .insert({
        qr_code_id: input.qr_code_id,
        anon_token_a: input.anon_token_a,
        anon_token_b: input.anon_token_b,
        device_a: input.device_a,
        device_b: input.device_b,
        participant_a_id: input.participant_a_id,
        participant_b_id: input.participant_b_id,
        ...(input.bound_at ? { bound_at: input.bound_at } : {}),
        kind: "note",
        expires_at: input.expires_at,
      })
      .select("id")
      .single();
    return (data ?? null) as { id: string } | null;
  }

  async insertOpeningMessage(chatId: string, body: string): Promise<void> {
    await this.deps.supabase.from("messages").insert({
      chat_id: chatId,
      sender_slot: "a",
      body,
    });
  }

  async findChatsForNote(noteId: string): Promise<NoteChatRecord[]> {
    const { data } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at, expires_at, last_activity_at, keep_a, keep_b, left_a_at, left_b_at, archived_a_at, archived_b_at, unarchived_a_at, unarchived_b_at, created_at",
      )
      .eq("qr_code_id", noteId)
      .order("created_at", { ascending: true });
    return (data ?? []) as NoteChatRecord[];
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
    const { data, error } = await this.deps.supabase
      .from("chats")
      .update({
        anon_token_b: input.anonToken,
        device_b: input.deviceId,
        participant_b_id: input.userId,
        expires_at: input.expiresAtIso,
        last_activity_at: input.lastActivityAtIso,
        archived_a_at: null,
        archived_b_at: null,
        ...(input.boundAtIso ? { bound_at: input.boundAtIso } : {}),
      })
      .eq("id", input.chatId)
      .is("anon_token_b", null)
      .is("device_b", null)
      .is("participant_b_id", null)
      .select("id")
      .maybeSingle();

    if (error) {
      throw new InternalError("Could not join chat.");
    }
    return Boolean(data);
  }

  async extendNoteExpiry(noteId: string, minExpiresAtIso: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .update({ expires_at: minExpiresAtIso })
      .eq("id", noteId)
      .lt("expires_at", minExpiresAtIso);
  }

  async deleteNote(noteId: string): Promise<void> {
    await this.deps.supabase
      .from("qr_codes")
      .delete()
      .eq("id", noteId)
      .eq("kind", "note");
  }

  async incrementClaimsUsed(noteId: string, nextClaimsUsed: number): Promise<void> {
    const { error } = await this.deps.supabase.rpc("increment_qr_claims_atomic", {
      p_note_id: noteId,
    });
    if (!error) return;
    if (error.code === "42883") {
      await this.deps.supabase
        .from("qr_codes")
        .update({ claims_used: nextClaimsUsed })
        .eq("id", noteId)
        .lt("claims_used", nextClaimsUsed);
    }
  }

  async updateNoteMessage(noteId: string, message: string): Promise<void> {
    const { error } = await this.deps.supabase
      .from("qr_codes")
      .update({ message })
      .eq("id", noteId);
    if (error) {
      throw new InternalError("Could not update secret note.");
    }
  }

  async updateActiveChatOpeners(noteId: string, message: string, nowMs: number): Promise<void> {
    const { data: chats } = await this.deps.supabase
      .from("chats")
      .select(
        "id, kind, expires_at, last_activity_at, keep_a, keep_b, left_a_at, left_b_at, unarchived_a_at, unarchived_b_at, anon_token_b, device_b, participant_b_id, created_at",
      )
      .eq("qr_code_id", noteId);

    for (const c of (chats ?? []) as NoteChatRecord[]) {
      if (isChatRecordExpired(c, nowMs)) continue;
      const { data: firstMsg } = await this.deps.supabase
        .from("messages")
        .select("id")
        .eq("chat_id", c.id)
        .eq("sender_slot", "a")
        .order("created_at", { ascending: true })
        .limit(1)
        .maybeSingle();
      if (firstMsg) {
        const editedIso = new Date(nowMs).toISOString();
        await this.deps.supabase
          .from("messages")
          .update({ body: message, edited_at: editedIso, updated_at: editedIso })
          .eq("id", firstMsg.id)
          .is("deleted_at", null);
      }
    }
  }

  async cleanupExpiredNote(noteId: string): Promise<void> {
    await this.deps.cleanupExpiredNote(noteId);
  }

  async cleanupExpiredChat(
    chat: Pick<
      NoteChatRecord,
      "id" | "qr_code_id" | "anon_token_b" | "device_b" | "participant_b_id"
    >,
  ): Promise<void> {
    await this.deps.cleanupExpiredChat({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: isChatPendingUnjoined(chat),
    });
  }
}
