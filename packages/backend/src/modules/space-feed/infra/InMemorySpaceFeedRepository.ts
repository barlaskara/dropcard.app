import type {
  FeedVoteValueDto,
  SpaceCommentStatusDto,
  SpacePostStatusDto,
} from "@dropnote/contracts";
import type {
  ModeratorContext,
  SpaceFeedCommentRow,
  SpaceFeedPostRow,
  SpaceFeedRepository,
  SpaceFeedSpaceInfo,
  UserCheckinState,
} from "../ports/SpaceFeedRepository";

export class InMemorySpaceFeedRepository implements SpaceFeedRepository {
  spaces: SpaceFeedSpaceInfo[] = [];
  checkins: Array<{
    space_id: string;
    user_id: string;
    paused_at: string | null;
    expires_at: string | null;
    last_seen_at: string;
  }> = [];
  posts: SpaceFeedPostRow[] = [];
  comments: SpaceFeedCommentRow[] = [];
  votes = new Map<string, Map<string, FeedVoteValueDto>>();
  mutes: Array<{
    space_id: string;
    user_id: string;
    moderator: ModeratorContext;
    reason?: string;
    expires_at: string | null;
  }> = [];

  async findSpaceByShortId(shortId: string): Promise<SpaceFeedSpaceInfo | null> {
    const lower = shortId.trim().toLowerCase();
    const found = this.spaces.find((s) => s.short_id.toLowerCase() === lower);
    if (found) return found;
    if (lower === "open") {
      const open: SpaceFeedSpaceInfo = {
        id: "space-open",
        short_id: "open",
        host_id: null,
        host_device_id: null,
        active: true,
        ends_at: null,
        require_preapproval: false,
        feed_paused: false,
      };
      this.spaces.push(open);
      return open;
    }
    return null;
  }

  async findSpaceByPostId(postId: string): Promise<SpaceFeedSpaceInfo | null> {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) return null;
    return this.spaces.find((s) => s.id === post.space_id) ?? null;
  }

  async findSpaceByCommentId(commentId: string): Promise<SpaceFeedSpaceInfo | null> {
    const comment = this.comments.find((c) => c.id === commentId);
    if (!comment) return null;
    return this.spaces.find((s) => s.id === comment.space_id) ?? null;
  }

  async findUserCheckinState(
    spaceId: string,
    userId: string,
    sinceIso: string,
    nowIso: string,
  ): Promise<UserCheckinState> {
    const row = this.checkins.find((c) => c.space_id === spaceId && c.user_id === userId);
    if (!row) return { exists: false, active: false, paused: false, expired: false };
    const nowMs = Date.parse(nowIso);
    const sinceMs = Date.parse(sinceIso);
    const lastSeenMs = Date.parse(row.last_seen_at);
    const expiresMs = row.expires_at ? Date.parse(row.expires_at) : null;
    const expired = (expiresMs !== null && expiresMs <= nowMs) || lastSeenMs < sinceMs;
    const paused = row.paused_at != null;
    return { exists: true, active: !expired && !paused, paused, expired };
  }

  async isUserMuted(spaceId: string, userId: string, nowIso: string): Promise<boolean> {
    const nowMs = Date.parse(nowIso);
    return this.mutes.some(
      (m) =>
        m.space_id === spaceId &&
        m.user_id === userId &&
        (m.expires_at == null || Date.parse(m.expires_at) > nowMs),
    );
  }

  private hydratePostForViewer(post: SpaceFeedPostRow, viewerUserId: string): SpaceFeedPostRow {
    const postVotes = this.votes.get(post.id);
    const myVote = postVotes?.get(viewerUserId) ?? 0;
    return { ...post, my_vote: myVote };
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
    const nowMs = Date.parse(input.nowIso);
    const visible = this.posts
      .filter((p) => {
        if (p.space_id !== input.spaceId) return false;
        if (Date.parse(p.expires_at) <= nowMs) return false;
        const statusOk =
          p.status === "approved" ||
          (p.status === "pending" &&
            (input.includePendingAll || p.author_user_id === input.viewerUserId));
        if (!statusOk) return false;
        if (
          input.geoBounds &&
          !p.pinned &&
          p.author_user_id !== input.viewerUserId &&
          p.lat !== null &&
          p.lng !== null
        ) {
          const { minLat, maxLat, minLng, maxLng } = input.geoBounds;
          if (p.lat < minLat || p.lat > maxLat || p.lng < minLng || p.lng > maxLng) {
            return false;
          }
        }
        return true;
      })
      .map((p) => this.hydratePostForViewer(p, input.viewerUserId));

    visible.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      if (input.sort === "top" && a.score !== b.score) return b.score - a.score;
      return Date.parse(b.created_at) - Date.parse(a.created_at);
    });

    return visible.slice(0, input.limit);
  }

  async findPostById(postId: string, viewerUserId: string): Promise<SpaceFeedPostRow | null> {
    const p = this.posts.find((item) => item.id === postId);
    return p ? this.hydratePostForViewer(p, viewerUserId) : null;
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
    const space = this.spaces.find((s) => s.id === input.spaceId);
    const code = (input.authorDeviceId ?? input.authorUserId).slice(0, 4).toUpperCase();
    const row: SpaceFeedPostRow = {
      id: crypto.randomUUID(),
      space_id: input.spaceId,
      short_id: space?.short_id ?? "open",
      author_user_id: input.authorUserId,
      author_device_id: input.authorDeviceId,
      author_display_hint: `Visitor #${code}`,
      author_avatar_seed: input.authorDeviceId ?? input.authorUserId,
      author_avatar_config: null,
      is_host: space?.host_id === input.authorUserId,
      body: input.body,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      location_label: input.locationLabel ?? null,
      status: input.status,
      pinned: false,
      upvotes: 0,
      downvotes: 0,
      score: 0,
      my_vote: 0,
      comments_count: 0,
      expires_at: input.expiresAtIso,
      edited_at: null,
      created_at: new Date().toISOString(),
    };
    this.posts.unshift(row);
    return row;
  }

  async updatePostBody(
    postId: string,
    body: string,
    editedAtIso: string,
    viewerUserId: string,
  ): Promise<SpaceFeedPostRow | null> {
    const post = this.posts.find((p) => p.id === postId);
    if (!post) return null;
    post.body = body;
    post.edited_at = editedAtIso;
    return this.hydratePostForViewer(post, viewerUserId);
  }

  async setVote(input: {
    postId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null> {
    const post = this.posts.find((p) => p.id === input.postId);
    if (!post) return null;

    let map = this.votes.get(input.postId);
    if (!map) {
      map = new Map();
      this.votes.set(input.postId, map);
    }
    if (input.value === 0) {
      map.delete(input.userId);
    } else {
      map.set(input.userId, input.value);
    }

    let upvotes = 0;
    let downvotes = 0;
    for (const v of map.values()) {
      if (v === 1) upvotes++;
      else if (v === -1) downvotes++;
    }
    post.upvotes = upvotes;
    post.downvotes = downvotes;
    post.score = upvotes - downvotes;

    return { upvotes, downvotes, score: post.score, myVote: input.value };
  }

  async listComments(input: {
    postId: string;
    includeHidden: boolean;
  }): Promise<SpaceFeedCommentRow[]> {
    return this.comments
      .filter((c) => c.post_id === input.postId && (input.includeHidden || c.status === "approved"))
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  }

  async findCommentById(commentId: string): Promise<SpaceFeedCommentRow | null> {
    return this.comments.find((c) => c.id === commentId) ?? null;
  }

  async createComment(input: {
    postId: string;
    spaceId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: SpaceFeedCommentRow; commentsCount: number }> {
    const space = this.spaces.find((s) => s.id === input.spaceId);
    const code = (input.authorDeviceId ?? input.authorUserId).slice(0, 4).toUpperCase();
    const comment: SpaceFeedCommentRow = {
      id: crypto.randomUUID(),
      post_id: input.postId,
      space_id: input.spaceId,
      author_user_id: input.authorUserId,
      author_device_id: input.authorDeviceId,
      author_display_hint: `Visitor #${code}`,
      author_avatar_seed: input.authorDeviceId ?? input.authorUserId,
      author_avatar_config: null,
      is_host: space?.host_id === input.authorUserId,
      body: input.body,
      status: "approved",
      edited_at: null,
      created_at: new Date().toISOString(),
    };
    this.comments.push(comment);
    const post = this.posts.find((p) => p.id === input.postId);
    if (post) {
      post.comments_count = this.comments.filter(
        (c) => c.post_id === input.postId && c.status === "approved",
      ).length;
    }
    return { comment, commentsCount: post?.comments_count ?? 1 };
  }

  async updateCommentBody(
    commentId: string,
    body: string,
    editedAtIso: string,
  ): Promise<SpaceFeedCommentRow | null> {
    const comment = this.comments.find((c) => c.id === commentId);
    if (!comment) return null;
    comment.body = body;
    comment.edited_at = editedAtIso;
    return comment;
  }

  async updatePostStatus(postId: string, status: SpacePostStatusDto): Promise<void> {
    const post = this.posts.find((p) => p.id === postId);
    if (post) post.status = status;
  }

  async setPostPinned(postId: string, pinned: boolean): Promise<void> {
    const post = this.posts.find((p) => p.id === postId);
    if (post) post.pinned = pinned;
  }

  async deletePost(postId: string): Promise<void> {
    this.posts = this.posts.filter((p) => p.id !== postId);
    this.comments = this.comments.filter((c) => c.post_id !== postId);
    this.votes.delete(postId);
  }

  async updateCommentStatus(commentId: string, status: SpaceCommentStatusDto): Promise<void> {
    const comment = this.comments.find((c) => c.id === commentId);
    if (!comment) return;
    comment.status = status;
    const post = this.posts.find((p) => p.id === comment.post_id);
    if (post) {
      post.comments_count = this.comments.filter(
        (c) => c.post_id === comment.post_id && c.status === "approved",
      ).length;
    }
  }

  async deleteComment(commentId: string): Promise<void> {
    const comment = this.comments.find((c) => c.id === commentId);
    this.comments = this.comments.filter((c) => c.id !== commentId);
    if (comment) {
      const post = this.posts.find((p) => p.id === comment.post_id);
      if (post) {
        post.comments_count = this.comments.filter(
          (c) => c.post_id === comment.post_id && c.status === "approved",
        ).length;
      }
    }
  }

  async upsertMute(input: {
    spaceId: string;
    userId: string;
    moderator: ModeratorContext;
    reason?: string;
    expiresAtIso: string | null;
  }): Promise<void> {
    this.mutes = this.mutes.filter(
      (m) => !(m.space_id === input.spaceId && m.user_id === input.userId),
    );
    this.mutes.push({
      space_id: input.spaceId,
      user_id: input.userId,
      moderator: input.moderator,
      reason: input.reason,
      expires_at: input.expiresAtIso,
    });
  }

  async kickUserCheckin(spaceId: string, userId: string): Promise<void> {
    this.checkins = this.checkins.filter(
      (c) => !(c.space_id === spaceId && c.user_id === userId),
    );
  }

  async deleteSpacePostsForClear(spaceId: string): Promise<number> {
    const before = this.posts.length;
    const removedIds = new Set(
      this.posts.filter((p) => p.space_id === spaceId).map((p) => p.id),
    );
    this.posts = this.posts.filter((p) => p.space_id !== spaceId);
    this.comments = this.comments.filter((c) => !removedIds.has(c.post_id));
    for (const pid of removedIds) this.votes.delete(pid);
    return before - this.posts.length;
  }
}
