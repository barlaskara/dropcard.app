import type {
  AirNoteCommentDto,
  AirNoteStatusDto,
  AirNoteVisibilityDto,
  AvatarConfigDto,
  FeedVoteValueDto,
} from "@dropnote/contracts";

export interface AirNoteRow {
  id: string;
  author_user_id: string;
  author_device_id: string | null;
  author_display_hint: string;
  author_avatar_seed: string;
  author_avatar_config: AvatarConfigDto | null;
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
  my_vote: FeedVoteValueDto;
  comments_count: number;
  expires_at: string;
  edited_at: string | null;
  created_at: string;
}

export interface AirNoteCommentRow {
  id: string;
  air_note_id: string;
  author_user_id: string;
  author_device_id: string | null;
  author_display_hint: string;
  author_avatar_seed: string;
  author_avatar_config: AvatarConfigDto | null;
  body: string;
  status: AirNoteStatusDto;
  edited_at: string | null;
  created_at: string;
}

export interface AirNotesRepository {
  findFriendUserIds(userId: string): Promise<Set<string>>;
  countActiveByAuthor(authorUserId: string, nowIso: string): Promise<number>;
  listNearbyCandidates(input: {
    minLat: number;
    maxLat: number;
    minLng: number;
    maxLng: number;
    viewerUserId: string | null;
    includeHidden: boolean;
    nowIso: string;
  }): Promise<AirNoteRow[]>;
  listByAuthor(authorUserId: string, nowIso: string): Promise<AirNoteRow[]>;
  findNoteById(airNoteId: string, viewerUserId: string | null): Promise<AirNoteRow | null>;
  createNote(input: {
    authorUserId: string;
    authorDeviceId: string | null;
    visibility: AirNoteVisibilityDto;
    body: string;
    placeLabel: string | null;
    lat: number;
    lng: number;
    radiusM: number;
    expiresAtIso: string;
  }): Promise<AirNoteRow>;
  updateNote(input: {
    airNoteId: string;
    body: string;
    placeLabel: string | null;
    visibility: AirNoteVisibilityDto;
    radiusM: number;
    editedAtIso: string;
    viewerUserId: string;
  }): Promise<AirNoteRow | null>;
  renewNote(airNoteId: string, expiresAtIso: string, viewerUserId: string): Promise<AirNoteRow | null>;
  deleteNote(airNoteId: string): Promise<void>;
  setNoteStatus(airNoteId: string, status: AirNoteStatusDto): Promise<void>;
  setVote(input: {
    airNoteId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null>;
  listComments(input: {
    airNoteId: string;
    includeHidden: boolean;
  }): Promise<AirNoteCommentRow[]>;
  findCommentById(commentId: string): Promise<AirNoteCommentRow | null>;
  createComment(input: {
    airNoteId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: AirNoteCommentRow; commentsCount: number }>;
  updateCommentBody(
    commentId: string,
    body: string,
    editedAtIso: string,
  ): Promise<AirNoteCommentRow | null>;
  setCommentStatus(commentId: string, status: AirNoteStatusDto): Promise<void>;
  deleteComment(commentId: string): Promise<void>;
}

export type AirNoteCommentPresenter = AirNoteCommentDto;
