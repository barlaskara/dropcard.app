import {
  LINK_NOT_ALLOWED_CODE,
  roundCoarseCoord,
  validateTextNoLinks,
  type SpaceCommentCreateInput,
  type SpaceCommentCreateOutput,
  type SpaceCommentEditInput,
  type SpaceCommentEditOutput,
  type SpaceCommentsListInput,
  type SpaceCommentsListOutput,
  type SpaceFeedCommentDto,
  type SpaceFeedListInput,
  type SpaceFeedListOutput,
  type SpaceFeedModerateInput,
  type SpaceFeedModerateOutput,
  type SpaceFeedPostDto,
  type SpacePostCreateInput,
  type SpacePostCreateOutput,
  type SpacePostEditInput,
  type SpacePostEditOutput,
  type SpacePostVoteInput,
  type SpacePostVoteOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../kernel/errors";
import { CHECKIN_ACTIVE_WINDOW_MS, haversineKm, isSpaceExpired, isSpaceHost } from "../../radar";
import type { SafetyService } from "../../safety";
import type {
  ModeratorContext,
  SpaceFeedCommentRow,
  SpaceFeedPostRow,
  SpaceFeedRepository,
  SpaceFeedSpaceInfo,
} from "../ports/SpaceFeedRepository";

export interface SpaceFeedActor extends Pick<ActorIdentity, "deviceId"> {
  userId: string;
  role?: "user" | "admin";
}

export interface SpaceFeedServiceDeps {
  repo: SpaceFeedRepository;
  safety?: SafetyService;
  now?: () => number;
}

const FORTY_EIGHT_HOURS_MS = 48 * 60 * 60 * 1000;
const DEFAULT_OPEN_FEED_RADIUS_KM = 15;

function mapPostRowToDto(
  row: SpaceFeedPostRow,
  viewerUserId: string,
  distanceKm: number | null = null,
): SpaceFeedPostDto {
  return {
    id: row.id,
    spaceId: row.space_id,
    shortId: row.short_id,
    authorDisplayHint: row.author_display_hint,
    authorAvatarSeed: row.author_avatar_seed,
    authorAvatarConfig: row.author_avatar_config,
    isMine: row.author_user_id === viewerUserId,
    isHost: row.is_host,
    body: row.body,
    locationLabel: row.location_label ?? null,
    distanceKm,
    status: row.status,
    pinned: row.pinned,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    myVote: row.my_vote,
    commentsCount: row.comments_count,
    expiresAt: Date.parse(row.expires_at),
    editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

function mapCommentRowToDto(row: SpaceFeedCommentRow, viewerUserId: string): SpaceFeedCommentDto {
  return {
    id: row.id,
    postId: row.post_id,
    authorDisplayHint: row.author_display_hint,
    authorAvatarSeed: row.author_avatar_seed,
    authorAvatarConfig: row.author_avatar_config,
    isMine: row.author_user_id === viewerUserId,
    isHost: row.is_host,
    body: row.body,
    status: row.status,
    editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

export class SpaceFeedService {
  private readonly repo: SpaceFeedRepository;
  private readonly safety?: SafetyService;
  private readonly now: () => number;

  constructor(deps: SpaceFeedServiceDeps) {
    this.repo = deps.repo;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
  }

  private resolveModeratorContext(
    space: SpaceFeedSpaceInfo,
    actor: SpaceFeedActor,
  ): ModeratorContext | null {
    if (space.short_id === "open") {
      return actor.role === "admin" ? { actorType: "admin", actorId: actor.userId } : null;
    }
    if (isSpaceHost(space, actor)) {
      return { actorType: "host", actorId: actor.userId };
    }
    if (actor.role === "admin") {
      return { actorType: "admin", actorId: actor.userId };
    }
    return null;
  }

  private async getBlockedUsers(actor: SpaceFeedActor): Promise<Set<string>> {
    if (!this.safety) return new Set();
    const blocked = await this.safety.getBlockedPeers({
      userId: actor.userId,
      deviceId: actor.deviceId,
      anonToken: null,
      requiresRotation: false,
      deviceMismatch: false,
    });
    return new Set(blocked.userIds);
  }

  async listFeed(actor: SpaceFeedActor, input: SpaceFeedListInput): Promise<SpaceFeedListOutput> {
    const space = await this.repo.findSpaceByShortId(input.shortId);
    const nowMs = this.now();
    if (!space || !space.active || isSpaceExpired(space.ends_at, nowMs)) {
      throw new NotFoundError("This Space is unavailable or has expired.");
    }

    const modCtx = this.resolveModeratorContext(space, actor);
    const canModerate = modCtx !== null;
    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();

    let checkinStatus: SpaceFeedListOutput["checkinStatus"] = "not_checked_in";
    if (canModerate) {
      checkinStatus = "moderator";
    } else if (space.short_id === "open") {
      checkinStatus = "active";
    } else {
      const state = await this.repo.findUserCheckinState(space.id, actor.userId, sinceIso, nowIso);
      if (state.active) {
        checkinStatus = "active";
      } else if (state.paused && !state.expired) {
        checkinStatus = "paused_away";
      } else {
        throw new ForbiddenError("Check in at this Space to view its live feed.", {
          code: "CHECKIN_REQUIRED",
        });
      }
    }

    const muted = canModerate ? false : await this.repo.isUserMuted(space.id, actor.userId, nowIso);
    const canPost =
      canModerate || (checkinStatus === "active" && !space.feed_paused && !muted);

    const viewerHasCoords =
      space.short_id === "open" &&
      typeof input.lat === "number" &&
      typeof input.lng === "number";
    const radiusKm = input.radiusKm ?? DEFAULT_OPEN_FEED_RADIUS_KM;
    let geoBounds:
      | { minLat: number; maxLat: number; minLng: number; maxLng: number }
      | undefined;
    if (viewerHasCoords) {
      const paddedKm = radiusKm + 1;
      const latDelta = paddedKm / 111.32;
      const cosLat = Math.max(0.1, Math.cos((input.lat! * Math.PI) / 180));
      const lngDelta = paddedKm / (111.32 * cosLat);
      const minLng = input.lng! - lngDelta;
      const maxLng = input.lng! + lngDelta;
      if (minLng >= -180 && maxLng <= 180) {
        geoBounds = {
          minLat: Math.max(-90, input.lat! - latDelta),
          maxLat: Math.min(90, input.lat! + latDelta),
          minLng,
          maxLng,
        };
      }
    }

    const [rows, blockedUsers] = await Promise.all([
      this.repo.listPosts({
        spaceId: space.id,
        viewerUserId: actor.userId,
        includePendingAll: canModerate && Boolean(input.includePending),
        sort: input.sort ?? "recent",
        limit: input.limit ?? 50,
        nowIso,
        geoBounds,
      }),
      this.getBlockedUsers(actor),
    ]);

    const visiblePosts: SpaceFeedPostDto[] = [];
    for (const r of rows) {
      if (blockedUsers.has(r.author_user_id)) continue;

      let distanceKm: number | null = null;
      if (viewerHasCoords && r.lat !== null && r.lng !== null) {
        const rawKm = haversineKm(input.lat!, input.lng!, r.lat, r.lng);
        distanceKm = Math.round(rawKm * 10) / 10;
        if (r.author_user_id !== actor.userId && !r.pinned && rawKm > radiusKm) {
          continue;
        }
      }
      visiblePosts.push(mapPostRowToDto(r, actor.userId, distanceKm));
    }

    return {
      posts: visiblePosts,
      canPost,
      canModerate,
      feedPaused: space.feed_paused,
      requirePreapproval: space.require_preapproval,
      checkinStatus,
    };
  }

  private async assertCanWriteToSpace(
    space: SpaceFeedSpaceInfo,
    actor: SpaceFeedActor,
  ): Promise<{ isModerator: boolean }> {
    const nowMs = this.now();
    if (!space.active || isSpaceExpired(space.ends_at, nowMs)) {
      throw new NotFoundError("This Space is unavailable or has expired.");
    }
    const modCtx = this.resolveModeratorContext(space, actor);
    if (modCtx) {
      return { isModerator: true };
    }
    if (space.feed_paused) {
      throw new ForbiddenError("Posting is temporarily paused by the host.");
    }

    const nowIso = new Date(nowMs).toISOString();
    if (await this.repo.isUserMuted(space.id, actor.userId, nowIso)) {
      throw new ForbiddenError("You are muted in this Space.");
    }

    if (space.short_id !== "open") {
      const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();
      const state = await this.repo.findUserCheckinState(space.id, actor.userId, sinceIso, nowIso);
      if (state.paused && !state.expired) {
        throw new ForbiddenError("Move back inside the venue radius to post or reply.", {
          code: "PAUSED_AWAY",
        });
      }
      if (!state.active) {
        throw new ForbiddenError("Check in at this Space to post or reply.", {
          code: "CHECKIN_REQUIRED",
        });
      }
    }

    return { isModerator: false };
  }

  async createPost(
    actor: SpaceFeedActor,
    input: SpacePostCreateInput,
  ): Promise<SpacePostCreateOutput> {
    const check = validateTextNoLinks(input.body);
    if (!check.ok) {
      throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const cleanLabel = input.locationLabel?.trim() || null;
    if (cleanLabel) {
      const labelCheck = validateTextNoLinks(cleanLabel);
      if (!labelCheck.ok) {
        throw new ValidationError(labelCheck.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const space = await this.repo.findSpaceByShortId(input.shortId);
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    const { isModerator } = await this.assertCanWriteToSpace(space, actor);
    const nowMs = this.now();
    let expiresAtMs = nowMs + FORTY_EIGHT_HOURS_MS;
    if (space.ends_at) {
      const endsMs = Date.parse(space.ends_at);
      if (Number.isFinite(endsMs) && endsMs < expiresAtMs) {
        expiresAtMs = endsMs;
      }
    }

    const isOpen = space.short_id === "open";
    const coarseLat = isOpen && typeof input.lat === "number" ? roundCoarseCoord(input.lat) : null;
    const coarseLng = isOpen && typeof input.lng === "number" ? roundCoarseCoord(input.lng) : null;

    const status = space.require_preapproval && !isModerator ? "pending" : "approved";
    const row = await this.repo.createPost({
      spaceId: space.id,
      authorUserId: actor.userId,
      authorDeviceId: actor.deviceId ?? null,
      body: input.body.trim(),
      lat: coarseLat,
      lng: coarseLng,
      locationLabel: isOpen ? cleanLabel : null,
      status,
      expiresAtIso: new Date(expiresAtMs).toISOString(),
    });

    return {
      post: mapPostRowToDto(row, actor.userId, coarseLat !== null ? 0 : null),
    };
  }

  async editPost(
    actor: SpaceFeedActor,
    input: SpacePostEditInput,
  ): Promise<SpacePostEditOutput> {
    const check = validateTextNoLinks(input.body);
    if (!check.ok) {
      throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const space = await this.repo.findSpaceByPostId(input.postId);
    if (!space) {
      throw new NotFoundError("Post not found.");
    }

    const post = await this.repo.findPostById(input.postId, actor.userId);
    if (
      !post ||
      post.status === "removed" ||
      post.status === "hidden" ||
      Date.parse(post.expires_at) <= this.now()
    ) {
      throw new NotFoundError("Post not found or expired.");
    }

    if (post.author_user_id !== actor.userId) {
      throw new ForbiddenError("You can only edit your own posts.");
    }

    await this.assertCanWriteToSpace(space, actor);

    const updated = await this.repo.updatePostBody(
      input.postId,
      input.body.trim(),
      new Date(this.now()).toISOString(),
      actor.userId,
    );
    if (!updated) {
      throw new NotFoundError("Post not found.");
    }

    return {
      post: mapPostRowToDto(updated, actor.userId),
    };
  }

  async votePost(actor: SpaceFeedActor, input: SpacePostVoteInput): Promise<SpacePostVoteOutput> {
    const space = await this.repo.findSpaceByPostId(input.postId);
    if (!space) {
      throw new NotFoundError("Post not found.");
    }

    await this.assertCanWriteToSpace(space, actor);

    const post = await this.repo.findPostById(input.postId, actor.userId);
    if (!post || post.status !== "approved" || Date.parse(post.expires_at) <= this.now()) {
      throw new NotFoundError("Post not found or unavailable for voting.");
    }

    const updated = await this.repo.setVote({
      postId: input.postId,
      userId: actor.userId,
      value: input.value,
    });
    if (!updated) {
      throw new NotFoundError("Post not found.");
    }

    return {
      ok: true,
      postId: input.postId,
      upvotes: updated.upvotes,
      downvotes: updated.downvotes,
      score: updated.score,
      myVote: updated.myVote,
    };
  }

  async listComments(
    actor: SpaceFeedActor,
    input: SpaceCommentsListInput,
  ): Promise<SpaceCommentsListOutput> {
    const space = await this.repo.findSpaceByPostId(input.postId);
    if (!space) {
      throw new NotFoundError("Post not found.");
    }

    const modCtx = this.resolveModeratorContext(space, actor);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();

    if (!modCtx && space.short_id !== "open") {
      const state = await this.repo.findUserCheckinState(space.id, actor.userId, sinceIso, nowIso);
      if (!state.active && !(state.paused && !state.expired)) {
        throw new ForbiddenError("Check in at this Space to read comments.", {
          code: "CHECKIN_REQUIRED",
        });
      }
    }

    const [rows, blockedUsers] = await Promise.all([
      this.repo.listComments({
        postId: input.postId,
        includeHidden: modCtx !== null,
      }),
      this.getBlockedUsers(actor),
    ]);

    return {
      comments: rows
        .filter((c) => !blockedUsers.has(c.author_user_id))
        .map((c) => mapCommentRowToDto(c, actor.userId)),
    };
  }

  async createComment(
    actor: SpaceFeedActor,
    input: SpaceCommentCreateInput,
  ): Promise<SpaceCommentCreateOutput> {
    const check = validateTextNoLinks(input.body);
    if (!check.ok) {
      throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const space = await this.repo.findSpaceByPostId(input.postId);
    if (!space) {
      throw new NotFoundError("Post not found.");
    }

    await this.assertCanWriteToSpace(space, actor);

    const post = await this.repo.findPostById(input.postId, actor.userId);
    if (!post || post.status !== "approved" || Date.parse(post.expires_at) <= this.now()) {
      throw new NotFoundError("Post not found.");
    }

    const { comment, commentsCount } = await this.repo.createComment({
      postId: input.postId,
      spaceId: space.id,
      authorUserId: actor.userId,
      authorDeviceId: actor.deviceId ?? null,
      body: input.body.trim(),
    });

    return {
      comment: mapCommentRowToDto(comment, actor.userId),
      commentsCount,
    };
  }

  async editComment(
    actor: SpaceFeedActor,
    input: SpaceCommentEditInput,
  ): Promise<SpaceCommentEditOutput> {
    const check = validateTextNoLinks(input.body);
    if (!check.ok) {
      throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const comment = await this.repo.findCommentById(input.commentId);
    if (!comment || comment.status !== "approved") {
      throw new NotFoundError("Comment not found.");
    }

    if (comment.author_user_id !== actor.userId) {
      throw new ForbiddenError("You can only edit your own comments.");
    }

    const space = await this.repo.findSpaceByCommentId(input.commentId);
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    await this.assertCanWriteToSpace(space, actor);

    const updated = await this.repo.updateCommentBody(
      input.commentId,
      input.body.trim(),
      new Date(this.now()).toISOString(),
    );
    if (!updated) {
      throw new NotFoundError("Comment not found.");
    }

    return {
      comment: mapCommentRowToDto(updated, actor.userId),
    };
  }

  async moderate(
    actor: SpaceFeedActor,
    input: SpaceFeedModerateInput,
  ): Promise<SpaceFeedModerateOutput> {
    const space = await this.repo.findSpaceByShortId(input.shortId);
    if (!space) {
      throw new NotFoundError("Space not found.");
    }

    const modCtx = this.resolveModeratorContext(space, actor);
    if (!modCtx) {
      throw new ForbiddenError(
        space.short_id === "open"
          ? "Only DropNote admins can moderate Open Space."
          : "Only the host or an admin can moderate this Space.",
      );
    }

    const nowMs = this.now();
    switch (input.action) {
      case "approve_post":
        await this.repo.updatePostStatus(input.targetId, "approved");
        break;
      case "pin_post":
        await this.repo.setPostPinned(input.targetId, true);
        break;
      case "unpin_post":
        await this.repo.setPostPinned(input.targetId, false);
        break;
      case "hide_post":
        await this.repo.updatePostStatus(input.targetId, "hidden");
        break;
      case "delete_post":
        await this.repo.deletePost(input.targetId);
        break;
      case "hide_comment":
        await this.repo.updateCommentStatus(input.targetId, "hidden");
        break;
      case "delete_comment":
        await this.repo.deleteComment(input.targetId);
        break;
      case "mute_author":
      case "kick_author": {
        let targetUserId = input.targetId;
        const post = await this.repo.findPostById(input.targetId, actor.userId);
        if (post && post.space_id === space.id) {
          targetUserId = post.author_user_id;
        } else {
          const comment = await this.repo.findCommentById(input.targetId);
          if (comment && comment.space_id === space.id) {
            targetUserId = comment.author_user_id;
          }
        }
        const muteMs = (input.muteMinutes ?? 1440) * 60_000;
        await this.repo.upsertMute({
          spaceId: space.id,
          userId: targetUserId,
          moderator: modCtx,
          reason: input.reason ?? (input.action === "kick_author" ? "Removed by host" : undefined),
          expiresAtIso: new Date(nowMs + muteMs).toISOString(),
        });
        if (input.action === "kick_author") {
          await this.repo.kickUserCheckin(space.id, targetUserId);
        }
        break;
      }
    }

    return {
      ok: true,
      action: input.action,
      targetId: input.targetId,
    };
  }

  async clearSpacePosts(spaceId: string): Promise<number> {
    return this.repo.deleteSpacePostsForClear(spaceId);
  }
}
