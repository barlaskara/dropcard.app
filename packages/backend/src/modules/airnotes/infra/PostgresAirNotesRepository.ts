import type {
  AirNoteStatusDto,
  AirNoteVisibilityDto,
  AvatarConfigDto,
  FeedVoteValueDto,
} from "@dropnote/contracts";
import type { Pool, PoolClient } from "pg";
import { InternalError } from "../../../kernel/errors";
import { parseDevicePresence } from "../../radar";
import type {
  AirNoteCommentRow,
  AirNoteRow,
  AirNotesRepository,
} from "../ports/AirNotesRepository";

function toIso(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

function resolveAuthorPresentation(row: {
  author_user_id: string;
  author_device_id: string | null;
  first_name?: string | null;
  device_label?: string | null;
}): {
  displayHint: string;
  avatarSeed: string;
  avatarConfig: AvatarConfigDto | null;
} {
  const meta = parseDevicePresence(row.device_label);
  const anonymity = meta.anonymity ?? 0.2;
  const profileName = anonymity < 0.85 && row.first_name?.trim() ? row.first_name.trim() : undefined;
  const fallbackCode = (row.author_device_id ?? row.author_user_id).slice(0, 4).toUpperCase();
  return {
    displayHint: profileName || meta.displayHint || `Visitor #${fallbackCode}`,
    avatarSeed: meta.avatarSeed || row.author_device_id || row.author_user_id,
    avatarConfig: meta.avatarConfig ?? null,
  };
}

interface RawAirNoteQueryRow {
  id: string;
  author_user_id: string;
  author_device_id: string | null;
  first_name: string | null;
  device_label: string | null;
  visibility: AirNoteVisibilityDto;
  body: string;
  place_label: string | null;
  lat: number;
  lng: number;
  radius_m: number;
  status: AirNoteStatusDto;
  upvotes: number;
  downvotes: number;
  score: number;
  my_vote: number | null;
  comments_count: number;
  expires_at: string | Date;
  edited_at: string | Date | null;
  created_at: string | Date;
}

interface RawCommentQueryRow {
  id: string;
  air_note_id: string;
  author_user_id: string;
  author_device_id: string | null;
  first_name: string | null;
  device_label: string | null;
  body: string;
  status: AirNoteStatusDto;
  edited_at: string | Date | null;
  created_at: string | Date;
}

const NOTE_SELECT_FIELDS = `
  an.id,
  an.author_user_id,
  an.author_device_id,
  p.first_name,
  d.label AS device_label,
  an.visibility,
  an.body,
  an.place_label,
  an.lat,
  an.lng,
  an.radius_m,
  an.status,
  an.upvotes,
  an.downvotes,
  an.score,
  COALESCE(v.value, 0) AS my_vote,
  an.comments_count,
  an.expires_at,
  an.edited_at,
  an.created_at
`;

export class PostgresAirNotesRepository implements AirNotesRepository {
  constructor(private readonly getPool: () => Pool) {}

  private mapNoteRow(r: RawAirNoteQueryRow): AirNoteRow {
    const pres = resolveAuthorPresentation(r);
    const voteVal = r.my_vote === 1 || r.my_vote === -1 ? r.my_vote : 0;
    return {
      id: r.id,
      author_user_id: r.author_user_id,
      author_device_id: r.author_device_id,
      author_display_hint: pres.displayHint,
      author_avatar_seed: pres.avatarSeed,
      author_avatar_config: pres.avatarConfig,
      visibility: r.visibility,
      body: r.body,
      place_label: r.place_label ?? null,
      lat: Number(r.lat),
      lng: Number(r.lng),
      radius_m: Number(r.radius_m),
      status: r.status,
      upvotes: Number(r.upvotes ?? 0),
      downvotes: Number(r.downvotes ?? 0),
      score: Number(r.score ?? 0),
      my_vote: voteVal,
      comments_count: Number(r.comments_count ?? 0),
      expires_at: toIso(r.expires_at),
      edited_at: r.edited_at ? toIso(r.edited_at) : null,
      created_at: toIso(r.created_at),
    };
  }

  private mapCommentRow(r: RawCommentQueryRow): AirNoteCommentRow {
    const pres = resolveAuthorPresentation(r);
    return {
      id: r.id,
      air_note_id: r.air_note_id,
      author_user_id: r.author_user_id,
      author_device_id: r.author_device_id,
      author_display_hint: pres.displayHint,
      author_avatar_seed: pres.avatarSeed,
      author_avatar_config: pres.avatarConfig,
      body: r.body,
      status: r.status,
      edited_at: r.edited_at ? toIso(r.edited_at) : null,
      created_at: toIso(r.created_at),
    };
  }

  private async refreshCommentsCount(client: PoolClient, airNoteId: string): Promise<number> {
    const res = await client.query(
      `UPDATE public.air_notes
       SET comments_count = (
         SELECT count(*)::int
         FROM public.air_note_comments
         WHERE air_note_id = $1 AND status = 'active'
       )
       WHERE id = $1
       RETURNING comments_count`,
      [airNoteId],
    );
    return Number((res.rows[0] as { comments_count?: number } | undefined)?.comments_count ?? 0);
  }

  async findFriendUserIds(userId: string): Promise<Set<string>> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT friend_id::text AS friend_id FROM (
         SELECT CASE
           WHEN c.participant_a_id = $1::uuid THEN c.participant_b_id
           ELSE c.participant_a_id
         END AS friend_id
         FROM public.chats c
         WHERE c.kind = 'contact'
           AND c.frozen_at IS NULL
           AND c.left_a_at IS NULL
           AND c.left_b_at IS NULL
           AND (c.participant_a_id = $1::uuid OR c.participant_b_id = $1::uuid)
         UNION
         SELECT CASE
           WHEN cr.from_user = $1::uuid THEN cr.to_user
           ELSE cr.from_user
         END AS friend_id
         FROM public.contact_requests cr
         WHERE cr.status = 'accepted'
           AND (cr.from_user = $1::uuid OR cr.to_user = $1::uuid)
       ) peers
       WHERE friend_id IS NOT NULL AND friend_id <> $1::uuid`,
      [userId],
    );
    const out = new Set<string>();
    for (const row of res.rows as Array<{ friend_id?: string }>) {
      if (row.friend_id) out.add(row.friend_id);
    }
    return out;
  }

  async countActiveByAuthor(authorUserId: string, nowIso: string): Promise<number> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT count(*)::int AS cnt
       FROM public.air_notes
       WHERE author_user_id = $1::uuid
         AND status = 'active'
         AND expires_at > $2::timestamptz`,
      [authorUserId, nowIso],
    );
    return Number((res.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
  }

  async listNearbyCandidates(input: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    viewerUserId: string | null;
    includeHidden: boolean;
    nowIso: string;
  }): Promise<AirNoteRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ${NOTE_SELECT_FIELDS}
       FROM public.air_notes an
       LEFT JOIN public.profiles p ON p.id = an.author_user_id
       LEFT JOIN public.devices d ON d.id = an.author_device_id
       LEFT JOIN public.air_note_votes v ON v.air_note_id = an.id AND v.user_id = $5::uuid
       WHERE an.expires_at > $6::timestamptz
         AND an.status <> 'removed'
         AND (
           an.status = 'active'
           OR $7::boolean = true
           OR ($5::uuid IS NOT NULL AND an.author_user_id = $5::uuid)
         )
         AND an.lat BETWEEN $1 AND $2
         AND an.lng BETWEEN $3 AND $4
       ORDER BY an.created_at DESC
       LIMIT 250`,
      [
        input.minLat,
        input.maxLat,
        input.minLng,
        input.maxLng,
        input.viewerUserId,
        input.nowIso,
        input.includeHidden,
      ],
    );
    return res.rows.map((r) => this.mapNoteRow(r as RawAirNoteQueryRow));
  }

  async listByAuthor(authorUserId: string, nowIso: string): Promise<AirNoteRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ${NOTE_SELECT_FIELDS}
       FROM public.air_notes an
       LEFT JOIN public.profiles p ON p.id = an.author_user_id
       LEFT JOIN public.devices d ON d.id = an.author_device_id
       LEFT JOIN public.air_note_votes v ON v.air_note_id = an.id AND v.user_id = $1::uuid
       WHERE an.author_user_id = $1::uuid
         AND an.status <> 'removed'
         AND an.expires_at > $2::timestamptz
       ORDER BY an.created_at DESC
       LIMIT 100`,
      [authorUserId, nowIso],
    );
    return res.rows.map((r) => this.mapNoteRow(r as RawAirNoteQueryRow));
  }

  async findNoteById(airNoteId: string, viewerUserId: string | null): Promise<AirNoteRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT ${NOTE_SELECT_FIELDS}
       FROM public.air_notes an
       LEFT JOIN public.profiles p ON p.id = an.author_user_id
       LEFT JOIN public.devices d ON d.id = an.author_device_id
       LEFT JOIN public.air_note_votes v ON v.air_note_id = an.id AND v.user_id = $2::uuid
       WHERE an.id = $1::uuid
       LIMIT 1`,
      [airNoteId, viewerUserId],
    );
    return res.rows[0] ? this.mapNoteRow(res.rows[0] as RawAirNoteQueryRow) : null;
  }

  async createNote(input: {
    authorUserId: string;
    authorDeviceId: string | null;
    visibility: AirNoteVisibilityDto;
    body: string;
    placeLabel: string | null;
    lat: number;
    lng: number;
    radiusM: number;
    expiresAtIso: string;
  }): Promise<AirNoteRow> {
    const pool = this.getPool();
    const res = await pool.query(
      `INSERT INTO public.air_notes (
         author_user_id, author_device_id, visibility, body, place_label,
         lat, lng, radius_m, status, expires_at
       ) VALUES ($1::uuid, $2::uuid, $3, $4, $5, $6, $7, $8, 'active', $9::timestamptz)
       RETURNING id`,
      [
        input.authorUserId,
        input.authorDeviceId,
        input.visibility,
        input.body,
        input.placeLabel,
        input.lat,
        input.lng,
        input.radiusM,
        input.expiresAtIso,
      ],
    );
    const id = (res.rows[0] as { id?: string } | undefined)?.id;
    if (!id) throw new InternalError("Could not drop AirNote.");
    const full = await this.findNoteById(id, input.authorUserId);
    if (!full) throw new InternalError("Could not drop AirNote.");
    return full;
  }

  async updateNote(input: {
    airNoteId: string;
    body: string;
    placeLabel: string | null;
    visibility: AirNoteVisibilityDto;
    radiusM: number;
    editedAtIso: string;
    viewerUserId: string;
  }): Promise<AirNoteRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.air_notes
       SET body = $2, place_label = $3, visibility = $4, radius_m = $5, edited_at = $6::timestamptz
       WHERE id = $1::uuid
       RETURNING id`,
      [
        input.airNoteId,
        input.body,
        input.placeLabel,
        input.visibility,
        input.radiusM,
        input.editedAtIso,
      ],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    return this.findNoteById(input.airNoteId, input.viewerUserId);
  }

  async renewNote(
    airNoteId: string,
    expiresAtIso: string,
    viewerUserId: string,
  ): Promise<AirNoteRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.air_notes
       SET expires_at = $2::timestamptz
       WHERE id = $1::uuid
       RETURNING id`,
      [airNoteId, expiresAtIso],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    return this.findNoteById(airNoteId, viewerUserId);
  }

  async deleteNote(airNoteId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(`DELETE FROM public.air_notes WHERE id = $1::uuid`, [airNoteId]);
  }

  async setNoteStatus(airNoteId: string, status: AirNoteStatusDto): Promise<void> {
    const pool = this.getPool();
    await pool.query(`UPDATE public.air_notes SET status = $2 WHERE id = $1::uuid`, [
      airNoteId,
      status,
    ]);
  }

  async setVote(input: {
    airNoteId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const lockRes = await client.query(
        `SELECT id FROM public.air_notes WHERE id = $1::uuid FOR UPDATE`,
        [input.airNoteId],
      );
      if ((lockRes.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return null;
      }

      if (input.value === 0) {
        await client.query(
          `DELETE FROM public.air_note_votes WHERE air_note_id = $1::uuid AND user_id = $2::uuid`,
          [input.airNoteId, input.userId],
        );
      } else {
        await client.query(
          `INSERT INTO public.air_note_votes (air_note_id, user_id, value)
           VALUES ($1::uuid, $2::uuid, $3)
           ON CONFLICT (air_note_id, user_id)
           DO UPDATE SET value = EXCLUDED.value`,
          [input.airNoteId, input.userId, input.value],
        );
      }

      const countsRes = await client.query(
        `SELECT
           COALESCE(SUM(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0)::int AS upvotes,
           COALESCE(SUM(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0)::int AS downvotes
         FROM public.air_note_votes
         WHERE air_note_id = $1::uuid`,
        [input.airNoteId],
      );
      const row = countsRes.rows[0] as { upvotes: number; downvotes: number };
      const upvotes = Number(row?.upvotes ?? 0);
      const downvotes = Number(row?.downvotes ?? 0);
      const score = upvotes - downvotes;

      await client.query(
        `UPDATE public.air_notes SET upvotes = $2, downvotes = $3, score = $4 WHERE id = $1::uuid`,
        [input.airNoteId, upvotes, downvotes, score],
      );

      await client.query("COMMIT");
      return { upvotes, downvotes, score, myVote: input.value };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async listComments(input: {
    airNoteId: string;
    includeHidden: boolean;
  }): Promise<AirNoteCommentRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         c.id,
         c.air_note_id,
         c.author_user_id,
         c.author_device_id,
         p.first_name,
         d.label AS device_label,
         c.body,
         c.status,
         c.edited_at,
         c.created_at
       FROM public.air_note_comments c
       LEFT JOIN public.profiles p ON p.id = c.author_user_id
       LEFT JOIN public.devices d ON d.id = c.author_device_id
       WHERE c.air_note_id = $1::uuid
         AND (c.status = 'active' OR ($2::boolean = true AND c.status = 'hidden'))
       ORDER BY c.created_at ASC
       LIMIT 100`,
      [input.airNoteId, input.includeHidden],
    );
    return res.rows.map((r) => this.mapCommentRow(r as RawCommentQueryRow));
  }

  async findCommentById(commentId: string): Promise<AirNoteCommentRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         c.id,
         c.air_note_id,
         c.author_user_id,
         c.author_device_id,
         p.first_name,
         d.label AS device_label,
         c.body,
         c.status,
         c.edited_at,
         c.created_at
       FROM public.air_note_comments c
       LEFT JOIN public.profiles p ON p.id = c.author_user_id
       LEFT JOIN public.devices d ON d.id = c.author_device_id
       WHERE c.id = $1::uuid
       LIMIT 1`,
      [commentId],
    );
    return res.rows[0] ? this.mapCommentRow(res.rows[0] as RawCommentQueryRow) : null;
  }

  async createComment(input: {
    airNoteId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: AirNoteCommentRow; commentsCount: number }> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const insRes = await client.query(
        `INSERT INTO public.air_note_comments (
           air_note_id, author_user_id, author_device_id, body, status
         ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4, 'active')
         RETURNING id`,
        [input.airNoteId, input.authorUserId, input.authorDeviceId, input.body],
      );
      const commentId = (insRes.rows[0] as { id?: string } | undefined)?.id;
      if (!commentId) throw new InternalError("Could not post comment.");

      const commentsCount = await this.refreshCommentsCount(client, input.airNoteId);
      await client.query("COMMIT");

      const comment = await this.findCommentById(commentId);
      if (!comment) throw new InternalError("Could not post comment.");
      return { comment, commentsCount };
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async updateCommentBody(
    commentId: string,
    body: string,
    editedAtIso: string,
  ): Promise<AirNoteCommentRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.air_note_comments
       SET body = $2, edited_at = $3::timestamptz
       WHERE id = $1::uuid
       RETURNING id`,
      [commentId, body, editedAtIso],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    return this.findCommentById(commentId);
  }

  async setCommentStatus(commentId: string, status: AirNoteStatusDto): Promise<void> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const upd = await client.query(
        `UPDATE public.air_note_comments SET status = $2 WHERE id = $1::uuid RETURNING air_note_id`,
        [commentId, status],
      );
      const airNoteId = (upd.rows[0] as { air_note_id?: string } | undefined)?.air_note_id;
      if (airNoteId) {
        await this.refreshCommentsCount(client, airNoteId);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async deleteComment(commentId: string): Promise<void> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const del = await client.query(
        `DELETE FROM public.air_note_comments WHERE id = $1::uuid RETURNING air_note_id`,
        [commentId],
      );
      const airNoteId = (del.rows[0] as { air_note_id?: string } | undefined)?.air_note_id;
      if (airNoteId) {
        await this.refreshCommentsCount(client, airNoteId);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }
}
