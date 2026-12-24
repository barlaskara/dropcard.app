import type {
  AvatarConfigDto,
  FeedVoteValueDto,
  SpaceCommentStatusDto,
  SpacePostStatusDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { InternalError } from "../../../kernel/errors";
import { parseDevicePresence } from "../../radar";
import type {
  ModeratorContext,
  SpaceFeedCommentRow,
  SpaceFeedPostRow,
  SpaceFeedRepository,
  SpaceFeedSpaceInfo,
  UserCheckinState,
} from "../ports/SpaceFeedRepository";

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

function toIso(val: string | Date): string {
  return val instanceof Date ? val.toISOString() : String(val);
}

export class PostgresSpaceFeedRepository implements SpaceFeedRepository {
  constructor(private readonly getPool: () => Pool) {}

  async findSpaceByShortId(shortId: string): Promise<SpaceFeedSpaceInfo | null> {
    const pool = this.getPool();
    const clean = shortId.trim().toLowerCase();
    if (clean === "open") {
      await pool.query(
        `INSERT INTO public.spaces (short_id, name, category, description, active)
         VALUES ('open', 'Nearby · Open', 'other', 'Everyone nearby with presence switched on.', true)
         ON CONFLICT (short_id) DO NOTHING`,
      );
    }

    const res = await pool.query(
      `SELECT id, short_id, host_id, host_device_id, active, ends_at,
              COALESCE(require_preapproval, false) AS require_preapproval,
              COALESCE(feed_paused, false) AS feed_paused
       FROM public.spaces
       WHERE lower(short_id) = lower($1)
       LIMIT 1`,
      [shortId.trim()],
    );
    const row = res.rows[0] as
      | {
          id: string;
          short_id: string;
          host_id: string | null;
          host_device_id: string | null;
          active: boolean;
          ends_at: string | Date | null;
          require_preapproval: boolean;
          feed_paused: boolean;
        }
      | undefined;
    if (!row) return null;
    return {
      ...row,
      ends_at: row.ends_at ? toIso(row.ends_at) : null,
    };
  }

  async findSpaceByPostId(postId: string): Promise<SpaceFeedSpaceInfo | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT s.id, s.short_id, s.host_id, s.host_device_id, s.active, s.ends_at,
              COALESCE(s.require_preapproval, false) AS require_preapproval,
              COALESCE(s.feed_paused, false) AS feed_paused
       FROM public.space_posts sp
       JOIN public.spaces s ON s.id = sp.space_id
       WHERE sp.id = $1
       LIMIT 1`,
      [postId],
    );
    const row = res.rows[0] as
      | {
          id: string;
          short_id: string;
          host_id: string | null;
          host_device_id: string | null;
          active: boolean;
          ends_at: string | Date | null;
          require_preapproval: boolean;
          feed_paused: boolean;
        }
      | undefined;
    if (!row) return null;
    return {
      ...row,
      ends_at: row.ends_at ? toIso(row.ends_at) : null,
    };
  }

  async findSpaceByCommentId(commentId: string): Promise<SpaceFeedSpaceInfo | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT s.id, s.short_id, s.host_id, s.host_device_id, s.active, s.ends_at,
              COALESCE(s.require_preapproval, false) AS require_preapproval,
              COALESCE(s.feed_paused, false) AS feed_paused
       FROM public.space_post_comments c
       JOIN public.spaces s ON s.id = c.space_id
       WHERE c.id = $1
       LIMIT 1`,
      [commentId],
    );
    const row = res.rows[0] as
      | {
          id: string;
          short_id: string;
          host_id: string | null;
          host_device_id: string | null;
          active: boolean;
          ends_at: string | Date | null;
          require_preapproval: boolean;
          feed_paused: boolean;
        }
      | undefined;
    if (!row) return null;
    return {
      ...row,
      ends_at: row.ends_at ? toIso(row.ends_at) : null,
    };
  }

  async findUserCheckinState(
    spaceId: string,
    userId: string,
    sinceIso: string,
    nowIso: string,
  ): Promise<UserCheckinState> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT paused_at, expires_at, last_seen_at
       FROM public.pool_checkins
       WHERE space_id = $1 AND user_id = $2
       ORDER BY last_seen_at DESC
       LIMIT 1`,
      [spaceId, userId],
    );
    const row = res.rows[0] as
      | {
          paused_at: string | Date | null;
          expires_at: string | Date | null;
          last_seen_at: string | Date;
        }
      | undefined;
    if (!row) {
      return { exists: false, active: false, paused: false, expired: false };
    }
    const nowMs = Date.parse(nowIso);
    const sinceMs = Date.parse(sinceIso);
    const lastSeenMs = Date.parse(toIso(row.last_seen_at));
    const expiresMs = row.expires_at ? Date.parse(toIso(row.expires_at)) : null;
    const expired = (expiresMs !== null && expiresMs <= nowMs) || lastSeenMs < sinceMs;
    const paused = row.paused_at != null;
    return {
      exists: true,
      active: !expired && !paused,
      paused,
      expired,
    };
  }

  async isUserMuted(spaceId: string, userId: string, nowIso: string): Promise<boolean> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT 1
       FROM public.space_member_mutes
       WHERE space_id = $1
         AND user_id = $2
         AND (expires_at IS NULL OR expires_at > $3::timestamptz)
       LIMIT 1`,
      [spaceId, userId, nowIso],
    );
    return (res.rowCount ?? 0) > 0;
  }

  private mapPostQueryRow(r: {
    id: string;
    space_id: string;
    short_id: string;
    host_id: string | null;
    author_user_id: string;
    author_device_id: string | null;
    first_name: string | null;
    device_label: string | null;
    body: string;
    lat: number | null;
    lng: number | null;
    location_label: string | null;
    status: SpacePostStatusDto;
    pinned: boolean;
    upvotes: number;
    downvotes: number;
    score: number;
    my_vote: number | null;
    comments_count: number;
    expires_at: string | Date;
    edited_at: string | Date | null;
    created_at: string | Date;
  }): SpaceFeedPostRow {
    const pres = resolveAuthorPresentation(r);
    const rawVote = Number(r.my_vote ?? 0);
    const myVote: FeedVoteValueDto = rawVote === 1 ? 1 : rawVote === -1 ? -1 : 0;
    return {
      id: r.id,
      space_id: r.space_id,
      short_id: r.short_id,
      author_user_id: r.author_user_id,
      author_device_id: r.author_device_id,
      author_display_hint: pres.displayHint,
      author_avatar_seed: pres.avatarSeed,
      author_avatar_config: pres.avatarConfig,
      is_host: r.host_id != null && r.host_id === r.author_user_id,
      body: r.body,
      lat: r.lat !== null && r.lat !== undefined ? Number(r.lat) : null,
      lng: r.lng !== null && r.lng !== undefined ? Number(r.lng) : null,
      location_label: r.location_label ?? null,
      status: r.status,
      pinned: Boolean(r.pinned),
      upvotes: Number(r.upvotes ?? 0),
      downvotes: Number(r.downvotes ?? 0),
      score: Number(r.score ?? 0),
      my_vote: myVote,
      comments_count: Number(r.comments_count ?? 0),
      expires_at: toIso(r.expires_at),
      edited_at: r.edited_at ? toIso(r.edited_at) : null,
      created_at: toIso(r.created_at),
    };
  }

  async listPosts(input: {
    spaceId: string;
    viewerUserId: string;
    includePendingAll: boolean;
    sort: "recent" | "top";
    limit: number;
    nowIso: string;
    geoBounds?: {
      minLat: number;
      maxLat: number;
      minLng: number;
      maxLng: number;
    };
  }): Promise<SpaceFeedPostRow[]> {
    const pool = this.getPool();
    const orderClause =
      input.sort === "top"
        ? "sp.pinned DESC, sp.score DESC, sp.created_at DESC"
        : "sp.pinned DESC, sp.created_at DESC";

    const params: unknown[] = [
      input.spaceId,
      input.viewerUserId,
      input.nowIso,
      input.includePendingAll,
    ];
    let geoClause = "";
    if (input.geoBounds) {
      const { minLat, maxLat, minLng, maxLng } = input.geoBounds;
      params.push(minLat, maxLat, minLng, maxLng);
      geoClause = `AND (
           sp.pinned = true
           OR sp.author_user_id = $2
           OR sp.lat IS NULL
           OR sp.lng IS NULL
           OR (sp.lat BETWEEN $5 AND $6 AND sp.lng BETWEEN $7 AND $8)
         )`;
    }
    params.push(input.limit);
    const limitParam = `$${params.length}`;

    const res = await pool.query(
      `SELECT
         sp.id,
         sp.space_id,
         s.short_id,
         s.host_id,
         sp.author_user_id,
         sp.author_device_id,
         p.first_name,
         d.label AS device_label,
         sp.body,
         sp.lat,
         sp.lng,
         sp.location_label,
         sp.status,
         sp.pinned,
         sp.upvotes,
         sp.downvotes,
         sp.score,
         COALESCE(v.value, 0) AS my_vote,
         sp.comments_count,
         sp.expires_at,
         sp.edited_at,
         sp.created_at
       FROM public.space_posts sp
       JOIN public.spaces s ON s.id = sp.space_id
       LEFT JOIN public.profiles p ON p.id = sp.author_user_id
       LEFT JOIN public.devices d ON d.id = sp.author_device_id
       LEFT JOIN public.space_post_votes v ON v.post_id = sp.id AND v.user_id = $2
       WHERE sp.space_id = $1
         AND sp.expires_at > $3::timestamptz
         AND (
           sp.status = 'approved'
           OR (sp.status = 'pending' AND ($4::boolean = true OR sp.author_user_id = $2))
         )
         ${geoClause}
       ORDER BY ${orderClause}
       LIMIT ${limitParam}`,
      params,
    );

    return res.rows.map((r) => this.mapPostQueryRow(r));
  }

  async findPostById(postId: string, viewerUserId: string): Promise<SpaceFeedPostRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         sp.id,
         sp.space_id,
         s.short_id,
         s.host_id,
         sp.author_user_id,
         sp.author_device_id,
         p.first_name,
         d.label AS device_label,
         sp.body,
         sp.lat,
         sp.lng,
         sp.location_label,
         sp.status,
         sp.pinned,
         sp.upvotes,
         sp.downvotes,
         sp.score,
         COALESCE(v.value, 0) AS my_vote,
         sp.comments_count,
         sp.expires_at,
         sp.edited_at,
         sp.created_at
       FROM public.space_posts sp
       JOIN public.spaces s ON s.id = sp.space_id
       LEFT JOIN public.profiles p ON p.id = sp.author_user_id
       LEFT JOIN public.devices d ON d.id = sp.author_device_id
       LEFT JOIN public.space_post_votes v ON v.post_id = sp.id AND v.user_id = $2
       WHERE sp.id = $1
       LIMIT 1`,
      [postId, viewerUserId],
    );
    return res.rows[0] ? this.mapPostQueryRow(res.rows[0]) : null;
  }

  async createPost(input: {
    spaceId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
    lat?: number | null;
    lng?: number | null;
    locationLabel?: string | null;
    status: SpacePostStatusDto;
    expiresAtIso: string;
  }): Promise<SpaceFeedPostRow> {
    const pool = this.getPool();
    const res = await pool.query(
      `INSERT INTO public.space_posts (space_id, author_user_id, author_device_id, body, lat, lng, location_label, status, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9::timestamptz)
       RETURNING id`,
      [
        input.spaceId,
        input.authorUserId,
        input.authorDeviceId,
        input.body,
        input.lat ?? null,
        input.lng ?? null,
        input.locationLabel ?? null,
        input.status,
        input.expiresAtIso,
      ],
    );
    const id = (res.rows[0] as { id?: string } | undefined)?.id;
    if (!id) throw new InternalError("Could not publish post.");
    const full = await this.findPostById(id, input.authorUserId);
    if (!full) throw new InternalError("Could not publish post.");
    return full;
  }

  async updatePostBody(
    postId: string,
    body: string,
    editedAtIso: string,
    viewerUserId: string,
  ): Promise<SpaceFeedPostRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.space_posts
       SET body = $2, edited_at = $3::timestamptz
       WHERE id = $1
       RETURNING id`,
      [postId, body, editedAtIso],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    return this.findPostById(postId, viewerUserId);
  }

  async setVote(input: {
    postId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const lockRes = await client.query(
        `SELECT id FROM public.space_posts WHERE id = $1 FOR UPDATE`,
        [input.postId],
      );
      if ((lockRes.rowCount ?? 0) === 0) {
        await client.query("ROLLBACK");
        return null;
      }

      if (input.value === 0) {
        await client.query(
          `DELETE FROM public.space_post_votes WHERE post_id = $1 AND user_id = $2`,
          [input.postId, input.userId],
        );
      } else {
        await client.query(
          `INSERT INTO public.space_post_votes (post_id, user_id, value)
           VALUES ($1, $2, $3)
           ON CONFLICT (post_id, user_id)
           DO UPDATE SET value = EXCLUDED.value`,
          [input.postId, input.userId, input.value],
        );
      }

      const countsRes = await client.query(
        `SELECT
           COALESCE(SUM(CASE WHEN value = 1 THEN 1 ELSE 0 END), 0)::int AS upvotes,
           COALESCE(SUM(CASE WHEN value = -1 THEN 1 ELSE 0 END), 0)::int AS downvotes
         FROM public.space_post_votes
         WHERE post_id = $1`,
        [input.postId],
      );
      const row = countsRes.rows[0] as { upvotes: number; downvotes: number };
      const upvotes = Number(row?.upvotes ?? 0);
      const downvotes = Number(row?.downvotes ?? 0);
      const score = upvotes - downvotes;

      await client.query(
        `UPDATE public.space_posts
         SET upvotes = $2, downvotes = $3, score = $4
         WHERE id = $1`,
        [input.postId, upvotes, downvotes, score],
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

  private mapCommentQueryRow(r: {
    id: string;
    post_id: string;
    space_id: string;
    host_id: string | null;
    author_user_id: string;
    author_device_id: string | null;
    first_name: string | null;
    device_label: string | null;
    body: string;
    status: SpaceCommentStatusDto;
    edited_at: string | Date | null;
    created_at: string | Date;
  }): SpaceFeedCommentRow {
    const pres = resolveAuthorPresentation(r);
    return {
      id: r.id,
      post_id: r.post_id,
      space_id: r.space_id,
      author_user_id: r.author_user_id,
      author_device_id: r.author_device_id,
      author_display_hint: pres.displayHint,
      author_avatar_seed: pres.avatarSeed,
      author_avatar_config: pres.avatarConfig,
      is_host: r.host_id != null && r.host_id === r.author_user_id,
      body: r.body,
      status: r.status,
      edited_at: r.edited_at ? toIso(r.edited_at) : null,
      created_at: toIso(r.created_at),
    };
  }

  async listComments(input: {
    postId: string;
    includeHidden: boolean;
  }): Promise<SpaceFeedCommentRow[]> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         c.id,
         c.post_id,
         c.space_id,
         s.host_id,
         c.author_user_id,
         c.author_device_id,
         p.first_name,
         d.label AS device_label,
         c.body,
         c.status,
         c.edited_at,
         c.created_at
       FROM public.space_post_comments c
       JOIN public.spaces s ON s.id = c.space_id
       LEFT JOIN public.profiles p ON p.id = c.author_user_id
       LEFT JOIN public.devices d ON d.id = c.author_device_id
       WHERE c.post_id = $1
         AND ($2::boolean = true OR c.status = 'approved')
       ORDER BY c.created_at ASC
       LIMIT 100`,
      [input.postId, input.includeHidden],
    );
    return res.rows.map((r) => this.mapCommentQueryRow(r));
  }

  async findCommentById(commentId: string): Promise<SpaceFeedCommentRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `SELECT
         c.id,
         c.post_id,
         c.space_id,
         s.host_id,
         c.author_user_id,
         c.author_device_id,
         p.first_name,
         d.label AS device_label,
         c.body,
         c.status,
         c.edited_at,
         c.created_at
       FROM public.space_post_comments c
       JOIN public.spaces s ON s.id = c.space_id
       LEFT JOIN public.profiles p ON p.id = c.author_user_id
       LEFT JOIN public.devices d ON d.id = c.author_device_id
       WHERE c.id = $1
       LIMIT 1`,
      [commentId],
    );
    return res.rows[0] ? this.mapCommentQueryRow(res.rows[0]) : null;
  }

  async createComment(input: {
    postId: string;
    spaceId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: SpaceFeedCommentRow; commentsCount: number }> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const insRes = await client.query(
        `INSERT INTO public.space_post_comments (post_id, space_id, author_user_id, author_device_id, body, status)
         VALUES ($1, $2, $3, $4, $5, 'approved')
         RETURNING id`,
        [input.postId, input.spaceId, input.authorUserId, input.authorDeviceId, input.body],
      );
      const commentId = (insRes.rows[0] as { id?: string } | undefined)?.id;
      if (!commentId) throw new InternalError("Could not post comment.");

      const cntRes = await client.query(
        `UPDATE public.space_posts
         SET comments_count = (
           SELECT count(*)::int FROM public.space_post_comments
           WHERE post_id = $1 AND status = 'approved'
         )
         WHERE id = $1
         RETURNING comments_count`,
        [input.postId],
      );
      const commentsCount = Number(
        (cntRes.rows[0] as { comments_count?: number } | undefined)?.comments_count ?? 1,
      );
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
  ): Promise<SpaceFeedCommentRow | null> {
    const pool = this.getPool();
    const res = await pool.query(
      `UPDATE public.space_post_comments
       SET body = $2, edited_at = $3::timestamptz
       WHERE id = $1
       RETURNING id`,
      [commentId, body, editedAtIso],
    );
    if ((res.rowCount ?? 0) === 0) return null;
    return this.findCommentById(commentId);
  }

  async updatePostStatus(postId: string, status: SpacePostStatusDto): Promise<void> {
    const pool = this.getPool();
    await pool.query(`UPDATE public.space_posts SET status = $2 WHERE id = $1`, [postId, status]);
  }

  async setPostPinned(postId: string, pinned: boolean): Promise<void> {
    const pool = this.getPool();
    await pool.query(`UPDATE public.space_posts SET pinned = $2 WHERE id = $1`, [postId, pinned]);
  }

  async deletePost(postId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(`DELETE FROM public.space_posts WHERE id = $1`, [postId]);
  }

  async updateCommentStatus(commentId: string, status: SpaceCommentStatusDto): Promise<void> {
    const pool = this.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const upd = await client.query(
        `UPDATE public.space_post_comments SET status = $2 WHERE id = $1 RETURNING post_id`,
        [commentId, status],
      );
      const postId = (upd.rows[0] as { post_id?: string } | undefined)?.post_id;
      if (postId) {
        await client.query(
          `UPDATE public.space_posts
           SET comments_count = (
             SELECT count(*)::int FROM public.space_post_comments
             WHERE post_id = $1 AND status = 'approved'
           )
           WHERE id = $1`,
          [postId],
        );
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
        `DELETE FROM public.space_post_comments WHERE id = $1 RETURNING post_id`,
        [commentId],
      );
      const postId = (del.rows[0] as { post_id?: string } | undefined)?.post_id;
      if (postId) {
        await client.query(
          `UPDATE public.space_posts
           SET comments_count = (
             SELECT count(*)::int FROM public.space_post_comments
             WHERE post_id = $1 AND status = 'approved'
           )
           WHERE id = $1`,
          [postId],
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  async upsertMute(input: {
    spaceId: string;
    userId: string;
    moderator: ModeratorContext;
    reason?: string;
    expiresAtIso: string | null;
  }): Promise<void> {
    const pool = this.getPool();
    await pool.query(
      `INSERT INTO public.space_member_mutes (space_id, user_id, moderator_type, moderator_id, reason, expires_at)
       VALUES ($1, $2, $3, $4, $5, $6::timestamptz)
       ON CONFLICT (space_id, user_id)
       DO UPDATE SET
         moderator_type = EXCLUDED.moderator_type,
         moderator_id = EXCLUDED.moderator_id,
         reason = EXCLUDED.reason,
         expires_at = EXCLUDED.expires_at`,
      [
        input.spaceId,
        input.userId,
        input.moderator.actorType,
        input.moderator.actorId,
        input.reason ?? null,
        input.expiresAtIso,
      ],
    );
  }

  async kickUserCheckin(spaceId: string, userId: string): Promise<void> {
    const pool = this.getPool();
    await pool.query(
      `DELETE FROM public.pool_checkins WHERE space_id = $1 AND user_id = $2`,
      [spaceId, userId],
    );
  }

  async deleteSpacePostsForClear(spaceId: string): Promise<number> {
    const pool = this.getPool();
    const res = await pool.query(`DELETE FROM public.space_posts WHERE space_id = $1`, [spaceId]);
    return res.rowCount ?? 0;
  }
}
