import type { Pool } from "pg";
import { ConflictError, InternalError } from "../../../kernel/errors";
import { isUniqueViolation, toIso, toIsoOrNull } from "../../../kernel/pgHelpers";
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

export interface PostgresNoteRepositoryDeps {
  getPool: () => Pool;
  cleanupExpiredNote: (noteId: string) => Promise<void>;
  cleanupExpiredChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
  }) => Promise<void>;
}

const NOTE_COLS = `id, short_id, kind, label, message, claim_limit, claims_used, locked, expires_at, created_at, owner_anon_token, owner_device_id, owner_id, doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label`;

const NOTE_CHAT_COLS = `id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b, participant_a_id, participant_b_id, bound_at, expires_at, last_activity_at, keep_a, keep_b, left_a_at, left_b_at, archived_a_at, archived_b_at, unarchived_a_at, unarchived_b_at, created_at`;

function mapNoteRow(row: Record<string, any>): NoteRecord {
  return {
    ...row,
    doodle_variants_hex: Array.isArray(row.doodle_variants_hex) ? row.doodle_variants_hex : [],
    expires_at: toIso(row.expires_at),
    created_at: toIso(row.created_at),
  } as NoteRecord;
}

function mapNoteChatRow(row: Record<string, any>): NoteChatRecord {
  return {
    ...row,
    bound_at: toIsoOrNull(row.bound_at),
    expires_at: toIsoOrNull(row.expires_at),
    last_activity_at: toIso(row.last_activity_at),
    left_a_at: toIsoOrNull(row.left_a_at),
    left_b_at: toIsoOrNull(row.left_b_at),
    archived_a_at: toIsoOrNull(row.archived_a_at),
    archived_b_at: toIsoOrNull(row.archived_b_at),
    unarchived_a_at: toIsoOrNull(row.unarchived_a_at),
    unarchived_b_at: toIsoOrNull(row.unarchived_b_at),
    created_at: toIso(row.created_at),
  } as NoteChatRecord;
}

export class PostgresNoteRepository implements NoteRepository {
  constructor(private readonly deps: PostgresNoteRepositoryDeps) {}

  async findActiveDoodleNotes(nowIso: string, limit: number): Promise<NoteRecord[]> {
    const res = await this.deps.getPool().query(
      `SELECT ${NOTE_COLS}
       FROM public.qr_codes
       WHERE doodle_hex IS NOT NULL
         AND locked = false
         AND expires_at > $1::timestamptz
       ORDER BY created_at DESC
       LIMIT $2`,
      [nowIso, limit],
    );
    return res.rows.map((r) => mapNoteRow(r as Record<string, any>));
  }

  async existsByShortId(shortId: string): Promise<boolean> {
    const res = await this.deps
      .getPool()
      .query(`SELECT id FROM public.qr_codes WHERE short_id = $1 LIMIT 1`, [shortId]);
    return res.rows.length > 0;
  }

  async findByShortIdVariants(variants: string[]): Promise<NoteRecord | null> {
    if (variants.length === 0) return null;
    const res = await this.deps
      .getPool()
      .query(`SELECT ${NOTE_COLS} FROM public.qr_codes WHERE short_id = ANY($1::text[]) LIMIT 1`, [
        variants,
      ]);
    const row = res.rows[0] as Record<string, any> | undefined;
    return row ? mapNoteRow(row) : null;
  }

  async findByChatId(chatId: string): Promise<NoteRecord | null> {
    const res = await this.deps.getPool().query(
      `SELECT q.id, q.short_id, q.kind, q.label, q.message, q.claim_limit, q.claims_used, q.locked,
              q.expires_at, q.created_at, q.owner_anon_token, q.owner_device_id, q.owner_id,
              q.doodle_hex, q.doodle_variants_hex, q.lat, q.lng, q.radius_m, q.location_label
       FROM public.chats c
       JOIN public.qr_codes q ON q.id = c.qr_code_id
       WHERE c.id = $1
       LIMIT 1`,
      [chatId],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    return row ? mapNoteRow(row) : null;
  }

  async createNote(input: CreateNoteRecordInput): Promise<NoteRecord> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.qr_codes (
           short_id, kind, label, message, claim_limit, claims_used, locked,
           expires_at, owner_anon_token, owner_device_id, owner_id,
           doodle_hex, doodle_variants_hex, lat, lng, radius_m, location_label
         )
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13::text[],$14,$15,$16,$17)
         RETURNING ${NOTE_COLS}`,
        [
          input.short_id,
          "note",
          input.label ?? null,
          input.message,
          input.claim_limit ?? 1,
          0,
          false,
          input.expires_at,
          input.owner_anon_token ?? null,
          input.owner_device_id ?? null,
          input.owner_id ?? null,
          input.doodle_hex ?? null,
          input.doodle_variants_hex ?? [],
          input.lat ?? null,
          input.lng ?? null,
          input.radius_m ?? null,
          input.location_label ?? null,
        ],
      );
      const row = res.rows[0] as Record<string, any> | undefined;
      if (!row) throw new InternalError("Failed to create note.");
      return mapNoteRow(row);
    } catch (err) {
      if (isUniqueViolation(err)) {
        throw new ConflictError("Short code collision.");
      }
      if (err instanceof InternalError) throw err;
      throw new InternalError("Failed to create note.");
    }
  }

  async createNoteChat(input: CreateNoteChatInput): Promise<{ id: string } | null> {
    const res = await this.deps.getPool().query(
      `INSERT INTO public.chats (
         qr_code_id, anon_token_a, anon_token_b, device_a, device_b,
         participant_a_id, participant_b_id, bound_at, kind, expires_at
       )
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'note',$9)
       RETURNING id`,
      [
        input.qr_code_id,
        input.anon_token_a,
        input.anon_token_b,
        input.device_a,
        input.device_b,
        input.participant_a_id,
        input.participant_b_id,
        input.bound_at ?? null,
        input.expires_at,
      ],
    );
    const row = res.rows[0] as { id: string } | undefined;
    return row ?? null;
  }

  async insertOpeningMessage(chatId: string, body: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`INSERT INTO public.messages (chat_id, sender_slot, body) VALUES ($1, 'a', $2)`, [
        chatId,
        body,
      ]);
  }

  async findChatsForNote(noteId: string): Promise<NoteChatRecord[]> {
    const res = await this.deps
      .getPool()
      .query(
        `SELECT ${NOTE_CHAT_COLS} FROM public.chats WHERE qr_code_id = $1 ORDER BY created_at ASC`,
        [noteId],
      );
    return res.rows.map((r) => mapNoteChatRow(r as Record<string, any>));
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
    try {
      const res = await this.deps.getPool().query(
        `UPDATE public.chats
         SET anon_token_b = $2,
             device_b = $3,
             participant_b_id = $4,
             expires_at = $5,
             last_activity_at = $6,
             archived_a_at = NULL,
             archived_b_at = NULL,
             bound_at = COALESCE($7::timestamptz, bound_at)
         WHERE id = $1
           AND anon_token_b IS NULL
           AND device_b IS NULL
           AND participant_b_id IS NULL
         RETURNING id`,
        [
          input.chatId,
          input.anonToken,
          input.deviceId,
          input.userId,
          input.expiresAtIso,
          input.lastActivityAtIso,
          input.boundAtIso ?? null,
        ],
      );
      return res.rows.length > 0;
    } catch {
      throw new InternalError("Could not join chat.");
    }
  }

  async extendNoteExpiry(noteId: string, minExpiresAtIso: string): Promise<void> {
    await this.deps.getPool().query(
      `UPDATE public.qr_codes
       SET expires_at = $2::timestamptz
       WHERE id = $1 AND expires_at < $2::timestamptz`,
      [noteId, minExpiresAtIso],
    );
  }

  async deleteNote(noteId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.qr_codes WHERE id = $1 AND kind = 'note'`, [noteId]);
  }

  async incrementClaimsUsed(noteId: string, _nextClaimsUsed: number): Promise<void> {
    await this.deps
      .getPool()
      .query(`SELECT public.increment_qr_claims_atomic($1::uuid)`, [noteId]);
  }

  async updateNoteMessage(noteId: string, message: string): Promise<void> {
    try {
      await this.deps
        .getPool()
        .query(`UPDATE public.qr_codes SET message = $2 WHERE id = $1`, [noteId, message]);
    } catch {
      throw new InternalError("Could not update secret note.");
    }
  }

  async updateActiveChatOpeners(noteId: string, message: string, nowMs: number): Promise<void> {
    const pool = this.deps.getPool();
    const res = await pool.query(
      `SELECT ${NOTE_CHAT_COLS} FROM public.chats WHERE qr_code_id = $1`,
      [noteId],
    );
    const editedIso = new Date(nowMs).toISOString();

    for (const raw of res.rows as Array<Record<string, any>>) {
      const c = mapNoteChatRow(raw);
      if (isChatRecordExpired(c, nowMs)) continue;

      const firstRes = await pool.query(
        `SELECT id FROM public.messages
         WHERE chat_id = $1 AND sender_slot = 'a'
         ORDER BY created_at ASC
         LIMIT 1`,
        [c.id],
      );
      const firstMsg = firstRes.rows[0] as { id: string } | undefined;
      if (firstMsg) {
        await pool.query(
          `UPDATE public.messages
           SET body = $2, edited_at = $3::timestamptz, updated_at = $3::timestamptz
           WHERE id = $1 AND deleted_at IS NULL`,
          [firstMsg.id, message, editedIso],
        );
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
