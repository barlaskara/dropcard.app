import type {
  AvatarConfigDto,
  FeedVoteValueDto,
  SpaceCommentStatusDto,
  SpacePostStatusDto,
} from "@dropnote/contracts";

export interface ModeratorContext {
  actorType: "host" | "admin";
  actorId: string;
}

export interface SpaceFeedSpaceInfo {
  id: string;
  short_id: string;
  host_id: string | null;
  host_device_id: string | null;
  active: boolean;
  ends_at: string | null;
  require_preapproval: boolean;
  feed_paused: boolean;
}

export interface SpaceFeedPostRow {
  id: string;
  space_id: string;
  short_id: string;
  author_user_id: string;
  author_device_id: string | null;
  author_display_hint: string;
  author_avatar_seed: string;
  author_avatar_config: AvatarConfigDto | null;
  is_host: boolean;
  body: string;
  lat: number | null;
  lng: number | null;
  location_label: string | null;
  status: SpacePostStatusDto;
  pinned: boolean;
  upvotes: number;
  downvotes: number;
  score: number;
  my_vote: FeedVoteValueDto;
  comments_count: number;
  expires_at: string;
  edited_at: string | null;
  created_at: string;
}

export interface SpaceFeedCommentRow {
  id: string;
  post_id: string;
  space_id: string;
  author_user_id: string;
  author_device_id: string | null;
  author_display_hint: string;
  author_avatar_seed: string;
  author_avatar_config: AvatarConfigDto | null;
  is_host: boolean;
  body: string;
  status: SpaceCommentStatusDto;
  edited_at: string | null;
  created_at: string;
}

export interface UserCheckinState {
  exists: boolean;
  active: boolean;
  paused: boolean;
  expired: boolean;
}

export interface SpaceFeedRepository {
  findSpaceByShortId(shortId: string): Promise<SpaceFeedSpaceInfo | null>;
  findSpaceByPostId(postId: string): Promise<SpaceFeedSpaceInfo | null>;
  findSpaceByCommentId(commentId: string): Promise<SpaceFeedSpaceInfo | null>;
  findUserCheckinState(
    spaceId: string,
    userId: string,
    sinceIso: string,
    nowIso: string,
  ): Promise<UserCheckinState>;
  isUserMuted(spaceId: string, userId: string, nowIso: string): Promise<boolean>;

  listPosts(input: {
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
  }): Promise<SpaceFeedPostRow[]>;
  findPostById(postId: string, viewerUserId: string): Promise<SpaceFeedPostRow | null>;
  createPost(input: {
    spaceId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
    lat?: number | null;
    lng?: number | null;
    locationLabel?: string | null;
    status: SpacePostStatusDto;
    expiresAtIso: string;
  }): Promise<SpaceFeedPostRow>;
  updatePostBody(
    postId: string,
    body: string,
    editedAtIso: string,
    viewerUserId: string,
  ): Promise<SpaceFeedPostRow | null>;
  setVote(input: {
    postId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null>;

  listComments(input: {
    postId: string;
    includeHidden: boolean;
  }): Promise<SpaceFeedCommentRow[]>;
  findCommentById(commentId: string): Promise<SpaceFeedCommentRow | null>;
  createComment(input: {
    postId: string;
    spaceId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: SpaceFeedCommentRow; commentsCount: number }>;
  updateCommentBody(
    commentId: string,
    body: string,
    editedAtIso: string,
  ): Promise<SpaceFeedCommentRow | null>;

  updatePostStatus(postId: string, status: SpacePostStatusDto): Promise<void>;
  setPostPinned(postId: string, pinned: boolean): Promise<void>;
  deletePost(postId: string): Promise<void>;
  updateCommentStatus(commentId: string, status: SpaceCommentStatusDto): Promise<void>;
  deleteComment(commentId: string): Promise<void>;
  upsertMute(input: {
    spaceId: string;
    userId: string;
    moderator: ModeratorContext;
    reason?: string;
    expiresAtIso: string | null;
  }): Promise<void>;
  kickUserCheckin(spaceId: string, userId: string): Promise<void>;
  deleteSpacePostsForClear(spaceId: string): Promise<number>;
}
