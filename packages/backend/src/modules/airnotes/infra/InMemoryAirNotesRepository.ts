import type {
  AirNoteStatusDto,
  AirNoteVisibilityDto,
  FeedVoteValueDto,
} from "@dropnote/contracts";
import type {
  AirNoteCommentRow,
  AirNoteRow,
  AirNotesRepository,
} from "../ports/AirNotesRepository";

interface StoredAirNote {
  id: string;
  author_user_id: string;
  author_device_id: string | null;
  visibility: AirNoteVisibilityDto;
  body: string;
  place_label: string | null;
  lat: number;
  lng: number;
  radius_m: number;
  status: AirNoteStatusDto;
  expires_at: string;
  edited_at: string | null;
  created_at: string;
}

interface StoredComment {
  id: string;
  air_note_id: string;
  author_user_id: string;
  author_device_id: string | null;
  body: string;
  status: AirNoteStatusDto;
  edited_at: string | null;
  created_at: string;
}

export class InMemoryAirNotesRepository implements AirNotesRepository {
  private readonly notes = new Map<string, StoredAirNote>();
  private readonly comments = new Map<string, StoredComment>();
  private readonly votes = new Map<string, Map<string, FeedVoteValueDto>>();
  private readonly friends = new Map<string, Set<string>>();

  seedFriends(userA: string, userB: string): void {
    if (!this.friends.has(userA)) this.friends.set(userA, new Set());
    if (!this.friends.has(userB)) this.friends.set(userB, new Set());
    this.friends.get(userA)!.add(userB);
    this.friends.get(userB)!.add(userA);
  }

  private computeVotes(noteId: string, viewerUserId: string | null) {
    const map = this.votes.get(noteId);
    let upvotes = 0;
    let downvotes = 0;
    let myVote: FeedVoteValueDto = 0;
    if (map) {
      for (const [uid, val] of map.entries()) {
        if (val === 1) upvotes += 1;
        if (val === -1) downvotes += 1;
        if (viewerUserId && uid === viewerUserId) myVote = val;
      }
    }
    return { upvotes, downvotes, score: upvotes - downvotes, my_vote: myVote };
  }

  private countActiveComments(noteId: string): number {
    let count = 0;
    for (const c of this.comments.values()) {
      if (c.air_note_id === noteId && c.status === "active") count += 1;
    }
    return count;
  }

  private toRow(note: StoredAirNote, viewerUserId: string | null): AirNoteRow {
    const voteStats = this.computeVotes(note.id, viewerUserId);
    return {
      ...note,
      author_display_hint: `Visitor #${note.author_user_id.slice(0, 4).toUpperCase()}`,
      author_avatar_seed: note.author_device_id ?? note.author_user_id,
      author_avatar_config: null,
      ...voteStats,
      comments_count: this.countActiveComments(note.id),
    };
  }

  private toCommentRow(comment: StoredComment): AirNoteCommentRow {
    return {
      ...comment,
      author_display_hint: `Visitor #${comment.author_user_id.slice(0, 4).toUpperCase()}`,
      author_avatar_seed: comment.author_device_id ?? comment.author_user_id,
      author_avatar_config: null,
    };
  }

  async findFriendUserIds(userId: string): Promise<Set<string>> {
    return new Set(this.friends.get(userId) ?? []);
  }

  async countActiveByAuthor(authorUserId: string, nowIso: string): Promise<number> {
    const nowMs = Date.parse(nowIso);
    let count = 0;
    for (const n of this.notes.values()) {
      if (
        n.author_user_id === authorUserId &&
        n.status === "active" &&
        Date.parse(n.expires_at) > nowMs
      ) {
        count += 1;
      }
    }
    return count;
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
    const nowMs = Date.parse(input.nowIso);
    const out: AirNoteRow[] = [];
    for (const n of this.notes.values()) {
      if (Date.parse(n.expires_at) <= nowMs) continue;
      if (n.status === "removed") continue;
      if (n.status === "hidden" && !input.includeHidden && n.author_user_id !== input.viewerUserId) {
        continue;
      }
      if (n.lat < input.minLat || n.lat > input.maxLat) continue;
      if (n.lng < input.minLng || n.lng > input.maxLng) continue;
      out.push(this.toRow(n, input.viewerUserId));
    }
    return out;
  }

  async listByAuthor(authorUserId: string, nowIso: string): Promise<AirNoteRow[]> {
    const nowMs = Date.parse(nowIso);
    return Array.from(this.notes.values())
      .filter(
        (n) =>
          n.author_user_id === authorUserId &&
          n.status !== "removed" &&
          Date.parse(n.expires_at) > nowMs,
      )
      .sort((a, b) => Date.parse(b.created_at) - Date.parse(a.created_at))
      .map((n) => this.toRow(n, authorUserId));
  }

  async findNoteById(airNoteId: string, viewerUserId: string | null): Promise<AirNoteRow | null> {
    const found = this.notes.get(airNoteId);
    return found ? this.toRow(found, viewerUserId) : null;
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
    const stored: StoredAirNote = {
      id: crypto.randomUUID(),
      author_user_id: input.authorUserId,
      author_device_id: input.authorDeviceId,
      visibility: input.visibility,
      body: input.body,
      place_label: input.placeLabel,
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radiusM,
      status: "active",
      expires_at: input.expiresAtIso,
      edited_at: null,
      created_at: new Date().toISOString(),
    };
    this.notes.set(stored.id, stored);
    return this.toRow(stored, input.authorUserId);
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
    const found = this.notes.get(input.airNoteId);
    if (!found) return null;
    found.body = input.body;
    found.place_label = input.placeLabel;
    found.visibility = input.visibility;
    found.radius_m = input.radiusM;
    found.edited_at = input.editedAtIso;
    return this.toRow(found, input.viewerUserId);
  }

  async renewNote(
    airNoteId: string,
    expiresAtIso: string,
    viewerUserId: string,
  ): Promise<AirNoteRow | null> {
    const found = this.notes.get(airNoteId);
    if (!found) return null;
    found.expires_at = expiresAtIso;
    return this.toRow(found, viewerUserId);
  }

  async deleteNote(airNoteId: string): Promise<void> {
    this.notes.delete(airNoteId);
    this.votes.delete(airNoteId);
    for (const [id, comment] of this.comments.entries()) {
      if (comment.air_note_id === airNoteId) {
        this.comments.delete(id);
      }
    }
  }

  async setNoteStatus(airNoteId: string, status: AirNoteStatusDto): Promise<void> {
    const found = this.notes.get(airNoteId);
    if (found) found.status = status;
  }

  async setVote(input: {
    airNoteId: string;
    userId: string;
    value: FeedVoteValueDto;
  }): Promise<{ upvotes: number; downvotes: number; score: number; myVote: FeedVoteValueDto } | null> {
    if (!this.notes.has(input.airNoteId)) return null;
    if (!this.votes.has(input.airNoteId)) this.votes.set(input.airNoteId, new Map());
    const map = this.votes.get(input.airNoteId)!;
    if (input.value === 0) {
      map.delete(input.userId);
    } else {
      map.set(input.userId, input.value);
    }
    const stats = this.computeVotes(input.airNoteId, input.userId);
    return {
      upvotes: stats.upvotes,
      downvotes: stats.downvotes,
      score: stats.score,
      myVote: stats.my_vote,
    };
  }

  async listComments(input: {
    airNoteId: string;
    includeHidden: boolean;
  }): Promise<AirNoteCommentRow[]> {
    return Array.from(this.comments.values())
      .filter(
        (c) =>
          c.air_note_id === input.airNoteId &&
          (c.status === "active" || (input.includeHidden && c.status === "hidden")),
      )
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at))
      .map((c) => this.toCommentRow(c));
  }

  async findCommentById(commentId: string): Promise<AirNoteCommentRow | null> {
    const found = this.comments.get(commentId);
    return found ? this.toCommentRow(found) : null;
  }

  async createComment(input: {
    airNoteId: string;
    authorUserId: string;
    authorDeviceId: string | null;
    body: string;
  }): Promise<{ comment: AirNoteCommentRow; commentsCount: number }> {
    const stored: StoredComment = {
      id: crypto.randomUUID(),
      air_note_id: input.airNoteId,
      author_user_id: input.authorUserId,
      author_device_id: input.authorDeviceId,
      body: input.body,
      status: "active",
      edited_at: null,
      created_at: new Date().toISOString(),
    };
    this.comments.set(stored.id, stored);
    return {
      comment: this.toCommentRow(stored),
      commentsCount: this.countActiveComments(input.airNoteId),
    };
  }

  async updateCommentBody(
    commentId: string,
    body: string,
    editedAtIso: string,
  ): Promise<AirNoteCommentRow | null> {
    const found = this.comments.get(commentId);
    if (!found) return null;
    found.body = body;
    found.edited_at = editedAtIso;
    return this.toCommentRow(found);
  }

  async setCommentStatus(commentId: string, status: AirNoteStatusDto): Promise<void> {
    const found = this.comments.get(commentId);
    if (found) found.status = status;
  }

  async deleteComment(commentId: string): Promise<void> {
    this.comments.delete(commentId);
  }
}
