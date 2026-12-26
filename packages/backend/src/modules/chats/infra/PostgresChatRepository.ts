import type { AvatarConfigDto } from "@dropnote/contracts";
import type { Pool } from "pg";
import type { ActorIdentity } from "../../../kernel/context";
import { InternalError } from "../../../kernel/errors";
import { isValidUuid, toIso, toIsoOrNull, toNumber } from "../../../kernel/pgHelpers";
import {
  isChatPendingUnjoined,
  type ChatMessageRecord,
  type ChatRowRecord,
} from "../domain/ChatPolicy";
import type {
  ChatMessageSummary,
  ChatRepository,
  PeerProfileSummary,
} from "../ports/ChatRepository";

export interface PostgresChatRepositoryDeps {
  getPool: () => Pool;
  cleanupExpiredChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    forceDeleteQr?: boolean;
  }) => Promise<void>;
}

const CHAT_WITH_QR_SELECT = `
  SELECT
    c.id, c.kind, c.qr_code_id, c.keep_a, c.keep_b, c.last_activity_at,
    c.created_at, c.bound_at, c.frozen_at, c.frozen_reason,
    c.left_a_at, c.left_b_at, c.archived_a_at, c.archived_b_at,
    c.unarchived_a_at, c.unarchived_b_at, c.title_a, c.title_b,
    c.last_read_a_at, c.last_read_b_at,
    c.device_a, c.device_b,
    c.participant_a_id, c.participant_b_id,
    q.message AS qr_message,
    q.short_id AS qr_short_id,
    q.label AS qr_label,
    q.claim_limit AS qr_claim_limit,
    q.claims_used AS qr_claims_used,
    q.doodle_hex AS qr_doodle_hex,
    q.lat AS qr_lat,
    q.lng AS qr_lng,
    q.radius_m AS qr_radius_m,
    q.location_label AS qr_location_label,
    q.expires_at AS qr_expires_at
  FROM public.chats c
  LEFT JOIN public.qr_codes q ON q.id = c.qr_code_id
`;

function mapChatRow(row: Record<string, any>): ChatRowRecord {
  const hasQr = row.qr_short_id != null || row.qr_message != null;
  return {
    id: row.id,
    kind: row.kind,
    qr_code_id: row.qr_code_id ?? null,
    keep_a: Boolean(row.keep_a),
    keep_b: Boolean(row.keep_b),
    last_activity_at: toIso(row.last_activity_at),
    created_at: toIso(row.created_at),
    bound_at: toIsoOrNull(row.bound_at),
    frozen_at: toIsoOrNull(row.frozen_at),
    frozen_reason: row.frozen_reason ?? null,
    left_a_at: toIsoOrNull(row.left_a_at),
    left_b_at: toIsoOrNull(row.left_b_at),
    archived_a_at: toIsoOrNull(row.archived_a_at),
    archived_b_at: toIsoOrNull(row.archived_b_at),
    unarchived_a_at: toIsoOrNull(row.unarchived_a_at),
    unarchived_b_at: toIsoOrNull(row.unarchived_b_at),
    title_a: row.title_a ?? null,
    title_b: row.title_b ?? null,
    last_read_a_at: toIsoOrNull(row.last_read_a_at),
    last_read_b_at: toIsoOrNull(row.last_read_b_at),
    device_a: row.device_a ?? null,
    device_b: row.device_b ?? null,
    participant_a_id: row.participant_a_id ?? null,
    participant_b_id: row.participant_b_id ?? null,
    qr_codes: hasQr
      ? {
          message: row.qr_message ?? "",
          short_id: row.qr_short_id ?? "",
          label: row.qr_label ?? null,
          claim_limit: row.qr_claim_limit ?? 1,
          claims_used: row.qr_claims_used ?? 0,
          doodle_hex: row.qr_doodle_hex ?? null,
          lat: row.qr_lat ?? null,
          lng: row.qr_lng ?? null,
          radius_m: row.qr_radius_m ?? null,
          location_label: row.qr_location_label ?? null,
          expires_at: toIsoOrNull(row.qr_expires_at),
        }
      : null,
  } as ChatRowRecord;
}

function mapMessageRow(row: Record<string, any>): ChatMessageRecord {
  return {
    id: row.id,
    sender_slot: row.sender_slot,
    body: row.body,
    created_at: toIso(row.created_at),
    edited_at: toIsoOrNull(row.edited_at),
    deleted_at: toIsoOrNull(row.deleted_at),
    updated_at: toIso(row.updated_at),
  } as ChatMessageRecord;
}

export class PostgresChatRepository implements ChatRepository {
  constructor(private readonly deps: PostgresChatRepositoryDeps) {}

  async findCandidateChatsForActor(
    actor: ActorIdentity,
    _nowIso: string,
  ): Promise<ChatRowRecord[]> {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (isValidUuid(actor.deviceId)) {
      params.push(actor.deviceId);
      const idx = params.length;
      clauses.push(`c.device_a = $${idx}::uuid OR c.device_b = $${idx}::uuid`);
    }
    if (isValidUuid(actor.userId)) {
      params.push(actor.userId);
      const idx = params.length;
      clauses.push(`c.participant_a_id = $${idx}::uuid OR c.participant_b_id = $${idx}::uuid`);
    }
    if (clauses.length === 0) return [];

    const res = await this.deps.getPool().query(
      `${CHAT_WITH_QR_SELECT}
       WHERE (${clauses.join(" OR ")})
       ORDER BY c.created_at DESC`,
      params,
    );

    return res.rows.map((r) => mapChatRow(r as Record<string, any>));
  }

  async findMessagesForChats(
    chatIds: string[],
  ): Promise<Array<ChatMessageRecord & { chat_id: string }>> {
    if (chatIds.length === 0) return [];
    const res = await this.deps.getPool().query(
      `SELECT id, chat_id, body, created_at, edited_at, deleted_at, updated_at, sender_slot
       FROM public.messages
       WHERE chat_id = ANY($1::uuid[])
       ORDER BY created_at DESC`,
      [chatIds],
    );
    return res.rows.map((r) => ({
      ...mapMessageRow(r as Record<string, any>),
      chat_id: String((r as Record<string, any>).chat_id),
    }));
  }

  async findChatMessageSummaries(chatIds: string[]): Promise<Map<string, ChatMessageSummary>> {
    const out = new Map<string, ChatMessageSummary>();
    if (chatIds.length === 0) return out;

    const res = await this.deps
      .getPool()
      .query(`SELECT * FROM public.list_chat_summaries($1::uuid[], $2::int)`, [chatIds, 20]);

    for (const row of res.rows as Array<Record<string, any>>) {
      out.set(row.chat_id, {
        chat_id: row.chat_id,
        message_count: toNumber(row.message_count, 0),
        last_body: row.last_body ?? null,
        last_at: toIsoOrNull(row.last_at),
        last_sender_slot: row.last_sender_slot ?? null,
        slot_a_ats: Array.isArray(row.slot_a_ats) ? row.slot_a_ats.map(toIso) : [],
        slot_b_ats: Array.isArray(row.slot_b_ats) ? row.slot_b_ats.map(toIso) : [],
      });
    }
    return out;
  }

  async findPeerNames(userIds: string[]): Promise<Map<string, string | null>> {
    const profiles = await this.findPeerProfiles(userIds);
    const out = new Map<string, string | null>();
    for (const [id, profile] of profiles) {
      out.set(id, profile.first_name);
    }
    return out;
  }

  async findPeerProfiles(userIds: string[]): Promise<Map<string, PeerProfileSummary>> {
    const out = new Map<string, PeerProfileSummary>();
    const unique = Array.from(new Set(userIds.filter(isValidUuid)));
    if (unique.length === 0) return out;

    const res = await this.deps
      .getPool()
      .query(
        `SELECT id, first_name, avatar_mode, photo_url, avatar_seed, avatar_config, anonymity
         FROM public.profiles
         WHERE id = ANY($1::uuid[])`,
        [unique],
      );
    for (const p of res.rows as Array<Record<string, any>>) {
      const photoUrl = typeof p.photo_url === "string" && p.photo_url ? p.photo_url : null;
      out.set(String(p.id), {
        first_name: p.first_name ?? null,
        avatar_mode: p.avatar_mode === "photo" && photoUrl ? "photo" : "cartoon",
        photo_url: photoUrl,
        avatar_seed: typeof p.avatar_seed === "string" && p.avatar_seed ? p.avatar_seed : null,
        avatar_config:
          p.avatar_config && typeof p.avatar_config === "object"
            ? (p.avatar_config as AvatarConfigDto)
            : null,
        anonymity:
          typeof p.anonymity === "number" && Number.isFinite(p.anonymity) ? p.anonymity : null,
      });
    }
    return out;
  }

  async findChatById(chatId: string): Promise<ChatRowRecord | null> {
    if (!isValidUuid(chatId)) return null;
    const res = await this.deps
      .getPool()
      .query(`${CHAT_WITH_QR_SELECT} WHERE c.id = $1::uuid LIMIT 1`, [chatId]);
    const row = res.rows[0] as Record<string, any> | undefined;
    return row ? mapChatRow(row) : null;
  }

  async findMessagesForChat(
    chatId: string,
    options?: { limit?: number; beforeIso?: string },
  ): Promise<{ messages: ChatMessageRecord[]; hasMore: boolean }> {
    const limit = options?.limit;
    if (limit && limit > 0) {
      const params: unknown[] = [chatId];
      let where = `chat_id = $1::uuid`;
      if (options?.beforeIso) {
        params.push(options.beforeIso);
        where += ` AND created_at < $${params.length}::timestamptz`;
      }
      params.push(limit + 1);
      const res = await this.deps.getPool().query(
        `SELECT id, sender_slot, body, created_at, edited_at, deleted_at, updated_at
         FROM public.messages
         WHERE ${where}
         ORDER BY created_at DESC, id DESC
         LIMIT $${params.length}`,
        params,
      );
      const rows = res.rows.map((r) => mapMessageRow(r as Record<string, any>));
      const hasMore = rows.length > limit;
      const sliced = hasMore ? rows.slice(0, limit) : rows;
      return { messages: sliced.reverse(), hasMore };
    }

    const res = await this.deps.getPool().query(
      `SELECT id, sender_slot, body, created_at, edited_at, deleted_at, updated_at
       FROM public.messages
       WHERE chat_id = $1::uuid
       ORDER BY created_at ASC`,
      [chatId],
    );
    return {
      messages: res.rows.map((r) => mapMessageRow(r as Record<string, any>)),
      hasMore: false,
    };
  }

  async countMessagesBySlot(chatId: string, senderSlot: "a" | "b"): Promise<number> {
    const res = await this.deps
      .getPool()
      .query(
        `SELECT count(*)::int AS cnt FROM public.messages WHERE chat_id = $1::uuid AND sender_slot = $2`,
        [chatId, senderSlot],
      );
    return toNumber(res.rows[0]?.cnt, 0);
  }

  async findMessagesAfter(chatId: string, sinceIso: string): Promise<ChatMessageRecord[]> {
    const res = await this.deps.getPool().query(
      `SELECT id, sender_slot, body, created_at, edited_at, deleted_at, updated_at
       FROM public.messages
       WHERE chat_id = $1::uuid AND updated_at > $2::timestamptz
       ORDER BY created_at ASC`,
      [chatId, sinceIso],
    );
    return res.rows.map((r) => mapMessageRow(r as Record<string, any>));
  }

  async findMessageById(chatId: string, messageId: string): Promise<ChatMessageRecord | null> {
    if (!isValidUuid(messageId)) return null;
    const res = await this.deps.getPool().query(
      `SELECT id, sender_slot, body, created_at, edited_at, deleted_at, updated_at
       FROM public.messages
       WHERE chat_id = $1::uuid AND id = $2::uuid
       LIMIT 1`,
      [chatId, messageId],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    return row ? mapMessageRow(row) : null;
  }

  async insertMessage(
    chatId: string,
    senderSlot: "a" | "b",
    body: string,
  ): Promise<ChatMessageRecord> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.messages (chat_id, sender_slot, body)
         VALUES ($1::uuid, $2, $3)
         RETURNING id, sender_slot, body, created_at, edited_at, deleted_at, updated_at`,
        [chatId, senderSlot, body],
      );
      const row = res.rows[0] as Record<string, any> | undefined;
      if (!row) throw new InternalError("Could not send message.");
      return mapMessageRow(row);
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not send message.");
    }
  }

  async updateMessageBody(
    chatId: string,
    messageId: string,
    body: string,
    editedAtIso: string,
  ): Promise<ChatMessageRecord> {
    try {
      const res = await this.deps.getPool().query(
        `UPDATE public.messages
         SET body = $3, edited_at = $4::timestamptz, updated_at = $4::timestamptz
         WHERE chat_id = $1::uuid AND id = $2::uuid AND deleted_at IS NULL
         RETURNING id, sender_slot, body, created_at, edited_at, deleted_at, updated_at`,
        [chatId, messageId, body, editedAtIso],
      );
      const row = res.rows[0] as Record<string, any> | undefined;
      if (!row) throw new InternalError("Could not update message.");
      return mapMessageRow(row);
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not update message.");
    }
  }

  async softDeleteMessage(
    chatId: string,
    messageId: string,
    deletedAtIso: string,
  ): Promise<ChatMessageRecord> {
    try {
      const res = await this.deps.getPool().query(
        `UPDATE public.messages
         SET body = '', deleted_at = $3::timestamptz, updated_at = $3::timestamptz
         WHERE chat_id = $1::uuid AND id = $2::uuid
         RETURNING id, sender_slot, body, created_at, edited_at, deleted_at, updated_at`,
        [chatId, messageId, deletedAtIso],
      );
      const row = res.rows[0] as Record<string, any> | undefined;
      if (!row) throw new InternalError("Could not delete message.");
      return mapMessageRow(row);
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not delete message.");
    }
  }

  async touchChatActivity(chatId: string, nowIso: string): Promise<void> {
    await this.deps.getPool().query(
      `UPDATE public.chats
       SET last_activity_at = $2::timestamptz,
           archived_a_at = NULL,
           archived_b_at = NULL
       WHERE id = $1::uuid`,
      [chatId, nowIso],
    );
  }

  /**
   * Advances only the caller's read cursor.
   * Retention invariant: NEVER touches last_activity_at.
   */
  async markSlotRead(chatId: string, slot: "a" | "b", readAtIso: string): Promise<void> {
    const col = slot === "a" ? "last_read_a_at" : "last_read_b_at";
    await this.deps.getPool().query(
      `UPDATE public.chats
       SET ${col} = GREATEST(COALESCE(${col}, '-infinity'::timestamptz), $2::timestamptz)
       WHERE id = $1::uuid`,
      [chatId, readAtIso],
    );
  }

  async markSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    try {
      const sql =
        slot === "a"
          ? `UPDATE public.chats SET left_a_at = $2::timestamptz, archived_a_at = NULL WHERE id = $1::uuid`
          : `UPDATE public.chats SET left_b_at = $2::timestamptz, archived_b_at = NULL WHERE id = $1::uuid`;
      await this.deps.getPool().query(sql, [chatId, nowIso]);
    } catch {
      throw new InternalError("Could not update chat leave status.");
    }
  }

  async purgeAnonymousSlot(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    const pool = this.deps.getPool();
    await pool.query(
      `DELETE FROM public.messages WHERE chat_id = $1::uuid AND sender_slot = $2`,
      [chatId, slot],
    );
    try {
      const sql =
        slot === "a"
          ? `UPDATE public.chats
             SET left_a_at = $2::timestamptz, device_a = NULL, keep_a = false, archived_a_at = NULL
             WHERE id = $1::uuid`
          : `UPDATE public.chats
             SET left_b_at = $2::timestamptz, device_b = NULL, keep_b = false, archived_b_at = NULL
             WHERE id = $1::uuid`;
      await pool.query(sql, [chatId, nowIso]);
    } catch {
      throw new InternalError("Could not purge inactive anonymous chat slot.");
    }
  }

  async updateSlotTitle(chatId: string, slot: "a" | "b", title: string | null): Promise<void> {
    try {
      const sql =
        slot === "a"
          ? `UPDATE public.chats SET title_a = $2 WHERE id = $1::uuid`
          : `UPDATE public.chats SET title_b = $2 WHERE id = $1::uuid`;
      await this.deps.getPool().query(sql, [chatId, title]);
    } catch {
      throw new InternalError("Could not rename chat.");
    }
  }

  async updateSlotArchiveState(
    chatId: string,
    slot: "a" | "b",
    patch: { archivedAt: string | null; unarchivedAt?: string | null },
  ): Promise<void> {
    try {
      const archCol = slot === "a" ? "archived_a_at" : "archived_b_at";
      const unarchCol = slot === "a" ? "unarchived_a_at" : "unarchived_b_at";
      if (patch.unarchivedAt !== undefined) {
        await this.deps.getPool().query(
          `UPDATE public.chats
           SET ${archCol} = $2::timestamptz, ${unarchCol} = $3::timestamptz
           WHERE id = $1::uuid`,
          [chatId, patch.archivedAt, patch.unarchivedAt],
        );
      } else {
        await this.deps.getPool().query(
          `UPDATE public.chats SET ${archCol} = $2::timestamptz WHERE id = $1::uuid`,
          [chatId, patch.archivedAt],
        );
      }
    } catch {
      throw new InternalError("Could not update chat archive status.");
    }
  }

  async extendNoteQrExpiry(qrCodeId: string, minExpiresAtIso: string): Promise<void> {
    await this.deps.getPool().query(
      `UPDATE public.qr_codes
       SET expires_at = $2::timestamptz
       WHERE id = $1::uuid AND kind = 'note' AND expires_at < $2::timestamptz`,
      [qrCodeId, minExpiresAtIso],
    );
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.qr_codes WHERE id = $1::uuid AND kind = 'note'`, [qrCodeId]);
  }

  async cleanupExpiredChat(
    chat: Pick<
      ChatRowRecord,
      "id" | "qr_code_id" | "device_b" | "participant_b_id"
    > & { forceDeleteQr?: boolean },
  ): Promise<void> {
    await this.deps.cleanupExpiredChat({
      chatId: chat.id,
      qrCodeId: chat.qr_code_id,
      wasPendingUnjoined: isChatPendingUnjoined(chat),
      forceDeleteQr: chat.forceDeleteQr,
    });
  }
}
