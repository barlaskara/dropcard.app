import type { GenderOptionDto } from "@dropnote/contracts";
import type { Pool } from "pg";
import type { ActorIdentity } from "../../../kernel/context";
import { ConflictError, InternalError } from "../../../kernel/errors";
import { isUniqueViolation, isValidUuid, toIso, toIsoOrNull } from "../../../kernel/pgHelpers";
import type { ChatRowRecord } from "../../chats";
import type {
  ContactChatRecord,
  ContactDevicePresenceSummary,
  ContactProfileSummary,
  ContactQrRecord,
  ContactRepository,
  ContactRequestRecord,
} from "../ports/ContactRepository";

export interface PostgresContactRepositoryDeps {
  getPool: () => Pool;
  findContactChat: (
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ) => Promise<string | null>;
  acceptRequest: (
    requestId: string,
    options?: { accepterDeviceId?: string | null },
  ) => Promise<string>;
  parseDevicePresence: (label: string | null | undefined) => ContactDevicePresenceSummary;
  cleanupExpiredNote: (noteId: string) => Promise<void>;
  cleanupChat: (args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }) => Promise<void>;
  pruneDmNotesForDeletedRequests: (
    rows: Array<{ id?: string | null; from_device?: string | null }>,
  ) => Promise<void>;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

export class PostgresContactRepository implements ContactRepository {
  constructor(private readonly deps: PostgresContactRepositoryDeps) {}

  async findContactQrByUser(userId: string): Promise<{ id: string; short_id: string } | null> {
    const res = await this.deps.getPool().query(
      `SELECT id, short_id FROM public.qr_codes
       WHERE kind = 'contact' AND owner_id = $1::uuid
       ORDER BY created_at ASC
       LIMIT 1`,
      [userId],
    );
    return (res.rows[0] as { id: string; short_id: string } | undefined) ?? null;
  }

  async findContactQrByDevice(
    deviceId: string,
  ): Promise<{ id: string; short_id: string; owner_id: string | null } | null> {
    const res = await this.deps.getPool().query(
      `SELECT id, short_id, owner_id FROM public.qr_codes
       WHERE kind = 'contact' AND owner_device_id = $1::uuid
       LIMIT 1`,
      [deviceId],
    );
    return (
      (res.rows[0] as { id: string; short_id: string; owner_id: string | null } | undefined) ?? null
    );
  }

  async bindContactQrOwner(qrId: string, userId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(
        `UPDATE public.qr_codes SET owner_id = $2::uuid WHERE id = $1::uuid AND owner_id IS NULL`,
        [qrId, userId],
      );
  }

  async shortIdExists(shortId: string): Promise<boolean> {
    const res = await this.deps
      .getPool()
      .query(`SELECT id FROM public.qr_codes WHERE short_id = $1 LIMIT 1`, [shortId]);
    return res.rows.length > 0;
  }

  async createContactQr(input: {
    short_id: string;
    owner_device_id: string;
    owner_anon_token: string | null;
    owner_id: string | null;
    expires_at: string;
  }): Promise<{ short_id: string }> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.qr_codes (
           short_id, kind, message, claim_limit,
           owner_device_id, owner_anon_token, owner_id, expires_at
         )
         VALUES ($1, 'contact', 'Personal contact code', 50, $2::uuid, $3, $4::uuid, $5::timestamptz)
         RETURNING short_id`,
        [
          input.short_id,
          input.owner_device_id,
          input.owner_anon_token,
          input.owner_id,
          input.expires_at,
        ],
      );
      const row = res.rows[0] as { short_id: string } | undefined;
      if (!row) throw new InternalError("Could not create your code.");
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) {
        const existing = await this.findContactQrByDevice(input.owner_device_id);
        if (existing && (!existing.owner_id || existing.owner_id === input.owner_id)) {
          return { short_id: existing.short_id };
        }
        throw new ConflictError("A personal code already exists for this device.");
      }
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not create your code.");
    }
  }

  async findQrByShortIdVariants(
    variants: string[],
    kind?: "note" | "contact",
  ): Promise<ContactQrRecord | null> {
    if (variants.length === 0) return null;
    const params: unknown[] = [variants];
    let sql = `SELECT id, kind, message, label, doodle_hex, owner_device_id, owner_anon_token,
                      owner_id, expires_at, locked, claim_limit, claims_used, short_id,
                      lat, lng, radius_m, location_label
               FROM public.qr_codes
               WHERE short_id = ANY($1::text[])`;
    if (kind) {
      params.push(kind);
      sql += ` AND kind = $2`;
    }
    sql += ` LIMIT 1`;
    const res = await this.deps.getPool().query(sql, params);
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      ...row,
      expires_at: toIso(row.expires_at),
    } as ContactQrRecord;
  }

  async cleanupExpiredNote(noteId: string): Promise<void> {
    await this.deps.cleanupExpiredNote(noteId);
  }

  async findChatsByQrCodeId(qrCodeId: string): Promise<ChatRowRecord[]> {
    const res = await this.deps.getPool().query(
      `SELECT id, kind, qr_code_id, anon_token_a, anon_token_b, device_a, device_b,
              participant_a_id, participant_b_id, left_a_at, left_b_at, expires_at, last_activity_at
       FROM public.chats
       WHERE qr_code_id = $1::uuid`,
      [qrCodeId],
    );
    return (res.rows as Array<Record<string, any>>).map(
      (r) =>
        ({
          ...r,
          left_a_at: toIsoOrNull(r.left_a_at),
          left_b_at: toIsoOrNull(r.left_b_at),
          expires_at: toIsoOrNull(r.expires_at),
          last_activity_at: toIso(r.last_activity_at),
        }) as ChatRowRecord,
    );
  }

  async findProfileFirstName(userId: string): Promise<string | null> {
    const res = await this.deps
      .getPool()
      .query(`SELECT first_name FROM public.profiles WHERE id = $1::uuid LIMIT 1`, [userId]);
    return (res.rows[0]?.first_name as string | null | undefined) ?? null;
  }

  async findLatestDeviceForUser(userId: string): Promise<string | null> {
    const res = await this.deps.getPool().query(
      `SELECT id FROM public.devices WHERE user_id = $1::uuid ORDER BY last_seen_at DESC LIMIT 1`,
      [userId],
    );
    return (res.rows[0]?.id as string | undefined) ?? null;
  }

  async findExistingContactChat(
    deviceX: string | null | undefined,
    deviceY: string | null | undefined,
    options?: { userX?: string | null; userY?: string | null },
  ): Promise<string | null> {
    return this.deps.findContactChat(deviceX, deviceY, options);
  }

  async findPendingRequest(filter: {
    fromUser?: string | null;
    toUser?: string | null;
    fromDevice?: string | null;
    toDevice?: string | null;
  }): Promise<{ id: string } | null> {
    if (filter.fromUser && filter.toUser) {
      const res = await this.deps.getPool().query(
        `SELECT id FROM public.contact_requests
         WHERE status = 'pending' AND from_user = $1::uuid AND to_user = $2::uuid
         LIMIT 1`,
        [filter.fromUser, filter.toUser],
      );
      return (res.rows[0] as { id: string } | undefined) ?? null;
    }
    if (filter.fromDevice && filter.toDevice) {
      const res = await this.deps.getPool().query(
        `SELECT id FROM public.contact_requests
         WHERE status = 'pending' AND from_device = $1::uuid AND to_device = $2::uuid
         LIMIT 1`,
        [filter.fromDevice, filter.toDevice],
      );
      return (res.rows[0] as { id: string } | undefined) ?? null;
    }
    return null;
  }

  async createContactRequest(input: {
    from_device: string;
    to_device: string;
    from_user: string | null;
    to_user: string | null;
  }): Promise<{ id: string }> {
    try {
      const res = await this.deps.getPool().query(
        `INSERT INTO public.contact_requests (from_device, to_device, from_user, to_user)
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid)
         RETURNING id`,
        [input.from_device, input.to_device, input.from_user, input.to_user],
      );
      const row = res.rows[0] as { id: string } | undefined;
      if (!row) throw new InternalError("Could not send connect request.");
      return row;
    } catch (err) {
      if (isUniqueViolation(err)) {
        const existing = await this.findPendingRequest({
          fromDevice: input.from_device,
          toDevice: input.to_device,
        });
        if (existing) return existing;
      }
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not send connect request.");
    }
  }

  async findRequestById(requestId: string): Promise<ContactRequestRecord | null> {
    if (!isValidUuid(requestId)) return null;
    const res = await this.deps.getPool().query(
      `SELECT id, from_device, from_user, to_device, to_user, status, created_at
       FROM public.contact_requests
       WHERE id = $1::uuid
       LIMIT 1`,
      [requestId],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;
    return {
      ...row,
      created_at: toIso(row.created_at),
    } as ContactRequestRecord;
  }

  async updateRequestStatus(requestId: string, status: "ignored" | "accepted"): Promise<void> {
    await this.deps
      .getPool()
      .query(
        `UPDATE public.contact_requests SET status = $2, updated_at = $3::timestamptz WHERE id = $1::uuid`,
        [requestId, status, new Date().toISOString()],
      );
  }

  async acceptRequest(
    requestId: string,
    options?: { accepterDeviceId?: string | null },
  ): Promise<string> {
    return this.deps.acceptRequest(requestId, options);
  }

  async findIncomingPendingRequests(
    actor: Pick<ActorIdentity, "deviceId" | "userId">,
  ): Promise<
    Array<{ id: string; from_device: string | null; from_user: string | null; created_at: string }>
  > {
    const clauses: string[] = [];
    const params: unknown[] = [];

    if (isValidUuid(actor.deviceId)) {
      params.push(actor.deviceId);
      clauses.push(`to_device = $${params.length}::uuid`);
    }
    if (isValidUuid(actor.userId)) {
      params.push(actor.userId);
      clauses.push(`to_user = $${params.length}::uuid`);
    }
    if (clauses.length === 0) return [];

    const res = await this.deps.getPool().query(
      `SELECT id, from_device, from_user, to_user, created_at
       FROM public.contact_requests
       WHERE status = 'pending' AND (${clauses.join(" OR ")})
       ORDER BY created_at DESC`,
      params,
    );

    return (res.rows as Array<Record<string, any>>)
      .filter((r) => r.to_user == null || (Boolean(actor.userId) && r.to_user === actor.userId))
      .map((r) => ({
        id: String(r.id),
        from_device: (r.from_device as string | null) ?? null,
        from_user: (r.from_user as string | null) ?? null,
        created_at: toIso(r.created_at),
      }));
  }

  async deleteStaleRequests(
    rows: Array<{ id: string; from_device: string | null }>,
  ): Promise<void> {
    if (rows.length === 0) return;
    const staleIds = rows.map((r) => r.id).filter(isValidUuid);
    if (staleIds.length > 0) {
      await this.deps
        .getPool()
        .query(`DELETE FROM public.contact_requests WHERE id = ANY($1::uuid[])`, [staleIds]);
    }
    await this.deps.pruneDmNotesForDeletedRequests(rows).catch(() => {});
  }

  async findProfilesByIds(userIds: string[]): Promise<Map<string, ContactProfileSummary>> {
    const profileMap = new Map<string, ContactProfileSummary>();
    const unique = Array.from(new Set(userIds.filter(isValidUuid)));
    if (unique.length === 0) return profileMap;

    const res = await this.deps.getPool().query(
      `SELECT id, first_name, age, gender, photo_url, avatar_mode
       FROM public.profiles
       WHERE id = ANY($1::uuid[])`,
      [unique],
    );

    for (const p of res.rows as Array<Record<string, any>>) {
      profileMap.set(p.id, {
        first_name: p.first_name ?? null,
        age: typeof p.age === "number" ? p.age : null,
        gender: normalizeGender(p.gender),
        photo_url: p.photo_url ?? null,
        avatar_mode: p.avatar_mode === "photo" && p.photo_url ? "photo" : "cartoon",
      });
    }
    return profileMap;
  }

  async findDevicePresenceByIds(
    deviceIds: string[],
  ): Promise<Map<string, ContactDevicePresenceSummary>> {
    const deviceMetaMap = new Map<string, ContactDevicePresenceSummary>();
    const unique = Array.from(new Set(deviceIds.filter(isValidUuid)));
    if (unique.length === 0) return deviceMetaMap;

    const res = await this.deps
      .getPool()
      .query(`SELECT id, label FROM public.devices WHERE id = ANY($1::uuid[])`, [unique]);

    for (const d of res.rows as Array<{ id: string; label?: string | null }>) {
      deviceMetaMap.set(d.id, this.deps.parseDevicePresence(d.label));
    }
    return deviceMetaMap;
  }

  async findChatById(chatId: string): Promise<ContactChatRecord | null> {
    if (!isValidUuid(chatId)) return null;
    const res = await this.deps.getPool().query(
      `SELECT c.id, c.kind, c.qr_code_id, c.keep_a, c.keep_b, c.expires_at, c.last_activity_at,
              c.created_at, c.left_a_at, c.left_b_at, c.archived_a_at, c.archived_b_at,
              c.unarchived_a_at, c.unarchived_b_at, c.device_a, c.device_b,
              c.anon_token_a, c.anon_token_b, c.participant_a_id, c.participant_b_id,
              q.expires_at AS qr_expires_at,
              q.claim_limit AS qr_claim_limit,
              q.claims_used AS qr_claims_used
       FROM public.chats c
       LEFT JOIN public.qr_codes q ON q.id = c.qr_code_id
       WHERE c.id = $1::uuid
       LIMIT 1`,
      [chatId],
    );
    const row = res.rows[0] as Record<string, any> | undefined;
    if (!row) return null;

    return {
      id: row.id,
      kind: row.kind,
      qr_code_id: row.qr_code_id ?? null,
      keep_a: Boolean(row.keep_a),
      keep_b: Boolean(row.keep_b),
      expires_at: toIsoOrNull(row.expires_at),
      last_activity_at: toIso(row.last_activity_at),
      created_at: toIso(row.created_at),
      left_a_at: toIsoOrNull(row.left_a_at),
      left_b_at: toIsoOrNull(row.left_b_at),
      archived_a_at: toIsoOrNull(row.archived_a_at),
      archived_b_at: toIsoOrNull(row.archived_b_at),
      unarchived_a_at: toIsoOrNull(row.unarchived_a_at),
      unarchived_b_at: toIsoOrNull(row.unarchived_b_at),
      device_a: row.device_a ?? null,
      device_b: row.device_b ?? null,
      anon_token_a: row.anon_token_a ?? null,
      anon_token_b: row.anon_token_b ?? null,
      participant_a_id: row.participant_a_id ?? null,
      participant_b_id: row.participant_b_id ?? null,
      qr_codes:
        row.qr_code_id != null && row.qr_expires_at != null
          ? {
              expires_at: toIso(row.qr_expires_at),
              claim_limit: row.qr_claim_limit ?? 1,
              claims_used: row.qr_claims_used ?? 0,
            }
          : null,
    } as ContactChatRecord;
  }

  async updateChatKeep(
    chatId: string,
    patch: {
      slot: "a" | "b";
      keep: boolean;
      nowIso: string;
    },
  ): Promise<{ keep_a: boolean; keep_b: boolean; kind: "note" | "contact" }> {
    try {
      const res = await this.deps.getPool().query(
        `SELECT * FROM public.toggle_chat_keep_atomic($1::uuid, $2::text, $3::boolean, $4::timestamptz)`,
        [chatId, patch.slot, patch.keep, patch.nowIso],
      );
      const row = res.rows[0] as { keep_a: boolean; keep_b: boolean; kind: string } | undefined;
      if (!row) {
        throw new InternalError("Could not update chat.");
      }
      return {
        keep_a: Boolean(row.keep_a),
        keep_b: Boolean(row.keep_b),
        kind: row.kind === "contact" ? "contact" : "note",
      };
    } catch (err) {
      if (err instanceof InternalError) throw err;
      throw new InternalError("Could not update chat.");
    }
  }

  async markChatSlotLeft(chatId: string, slot: "a" | "b", nowIso: string): Promise<void> {
    try {
      const sql =
        slot === "a"
          ? `UPDATE public.chats SET left_a_at = $2::timestamptz WHERE id = $1::uuid`
          : `UPDATE public.chats SET left_b_at = $2::timestamptz WHERE id = $1::uuid`;
      await this.deps.getPool().query(sql, [chatId, nowIso]);
    } catch {
      throw new InternalError("Could not update chat leave status.");
    }
  }

  async deleteNoteQr(qrCodeId: string): Promise<void> {
    await this.deps
      .getPool()
      .query(`DELETE FROM public.qr_codes WHERE id = $1::uuid AND kind = 'note'`, [qrCodeId]);
  }

  async cleanupChat(args: {
    chatId: string;
    qrCodeId: string | null;
    wasPendingUnjoined: boolean;
    pruneExpiredDevices?: boolean;
    forceDeleteQr?: boolean;
  }): Promise<void> {
    await this.deps.cleanupChat(args);
  }
}
