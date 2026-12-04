import {
  AIRNOTE_DEFAULT_EXPIRY_DAYS,
  AIRNOTE_MAX_EXPIRY_DAYS,
  AIRNOTE_MAX_RADIUS_M,
  AIRNOTE_MIN_RADIUS_M,
  LINK_NOT_ALLOWED_CODE,
  validateTextNoLinks,
  type AirNoteCommentCreateInput,
  type AirNoteCommentCreateOutput,
  type AirNoteCommentDto,
  type AirNoteCommentEditInput,
  type AirNoteCommentEditOutput,
  type AirNoteCommentsListInput,
  type AirNoteCommentsListOutput,
  type AirNoteCreateInput,
  type AirNoteCreateOutput,
  type AirNoteDeleteInput,
  type AirNoteDeleteOutput,
  type AirNoteDto,
  type AirNoteEditInput,
  type AirNoteEditOutput,
  type AirNoteModerateInput,
  type AirNoteModerateOutput,
  type AirNoteRenewInput,
  type AirNoteRenewOutput,
  type AirNoteVoteInput,
  type AirNoteVoteOutput,
  type AirNotesMineOutput,
  type AirNotesNearbyInput,
  type AirNotesNearbyOutput,
} from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../kernel/errors";
import { haversineMeters } from "../../radar";
import type { SafetyService } from "../../safety";
import type {
  AirNoteCommentRow,
  AirNoteRow,
  AirNotesRepository,
} from "../ports/AirNotesRepository";

export interface AirNotesActor extends Pick<ActorIdentity, "deviceId"> {
  userId: string;
  role?: "user" | "admin";
}

export interface AirNotesServiceDeps {
  repo: AirNotesRepository;
  safety?: SafetyService;
  now?: () => number;
}

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_ACTIVE_AIRNOTES_PER_USER = 50;
const MAX_GPS_ACCURACY_GRACE_M = 75;
const DEFAULT_DISCOVERY_RADIUS_KM = 5;

function effectiveAccuracyGrace(accuracyM?: number): number {
  return Math.min(MAX_GPS_ACCURACY_GRACE_M, Math.max(0, Math.round(accuracyM ?? 0)));
}

function mapRowToDto(
  row: AirNoteRow,
  options: {
    viewerUserId: string | null;
    distanceM: number | null;
    unlocked: boolean;
  },
): AirNoteDto {
  const isMine = options.viewerUserId !== null && row.author_user_id === options.viewerUserId;
  return {
    id: row.id,
    visibility: row.visibility,
    placeLabel: row.place_label,
    lat: row.lat,
    lng: row.lng,
    radiusM: row.radius_m,
    distanceM: options.distanceM,
    unlocked: options.unlocked,
    isMine,
    body: options.unlocked ? row.body : null,
    authorDisplayHint: options.unlocked ? row.author_display_hint : null,
    authorAvatarSeed: options.unlocked ? row.author_avatar_seed : null,
    authorAvatarConfig: options.unlocked ? row.author_avatar_config : null,
    status: row.status,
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

function mapCommentRowToDto(
  row: AirNoteCommentRow,
  viewerUserId: string | null,
): AirNoteCommentDto {
  return {
    id: row.id,
    airNoteId: row.air_note_id,
    authorDisplayHint: row.author_display_hint,
    authorAvatarSeed: row.author_avatar_seed,
    authorAvatarConfig: row.author_avatar_config,
    isMine: viewerUserId !== null && row.author_user_id === viewerUserId,
    body: row.body,
    status: row.status,
    editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

function computeBoundingBox(lat: number, lng: number, radiusKm: number) {
  const latDelta = radiusKm / 111.0;
  const cosLat = Math.max(0.15, Math.abs(Math.cos((lat * Math.PI) / 180)));
  const lngDelta = radiusKm / (111.0 * cosLat);
  return {
    minLat: Math.max(-90, lat - latDelta),
    maxLat: Math.min(90, lat + latDelta),
    minLng: Math.max(-180, lng - lngDelta),
    maxLng: Math.min(180, lng + lngDelta),
  };
}

export class AirNotesService {
  private readonly repo: AirNotesRepository;
  private readonly safety?: SafetyService;
  private readonly now: () => number;

  constructor(deps: AirNotesServiceDeps) {
    this.repo = deps.repo;
    this.safety = deps.safety;
    this.now = deps.now ?? (() => Date.now());
  }

  private async getBlockedUsers(actor: AirNotesActor | null): Promise<Set<string>> {
    if (!actor || !this.safety) return new Set();
    const blocked = await this.safety.getBlockedPeers({
      userId: actor.userId,
      deviceId: actor.deviceId,
      anonToken: null,
      requiresRotation: false,
      deviceMismatch: false,
    });
    return new Set(blocked.userIds);
  }

  private isNoteVisibleToActor(
    row: AirNoteRow,
    actor: AirNotesActor | null,
    friendIds: ReadonlySet<string>,
    blockedUsers: ReadonlySet<string>,
  ): boolean {
    const isMine = actor !== null && row.author_user_id === actor.userId;
    if (!isMine && blockedUsers.has(row.author_user_id)) {
      return false;
    }
    if (row.visibility === "public") return true;
    if (!actor) return false;
    if (isMine) return true;
    if (row.visibility === "friends") {
      return friendIds.has(row.author_user_id);
    }
    return false;
  }

  private async resolveAccessibleNote(
    actor: AirNotesActor | null,
    airNoteId: string,
    coords: { lat: number; lng: number; accuracyM?: number },
    options: { requireActiveStatus?: boolean } = {},
  ): Promise<{ note: AirNoteRow; distanceM: number; isMine: boolean; isAdmin: boolean }> {
    const nowMs = this.now();
    const isAdmin = actor?.role === "admin";
    const note = await this.repo.findNoteById(airNoteId, actor?.userId ?? null);
    if (!note || note.status === "removed" || Date.parse(note.expires_at) <= nowMs) {
      throw new NotFoundError("This AirNote could not be found or has expired.");
    }

    const isMine = actor !== null && note.author_user_id === actor.userId;
    if (note.status === "hidden" && !isMine && !isAdmin) {
      throw new NotFoundError("This AirNote could not be found or has expired.");
    }

    const [friendIds, blockedUsers] = await Promise.all([
      actor ? this.repo.findFriendUserIds(actor.userId) : Promise.resolve(new Set<string>()),
      this.getBlockedUsers(actor),
    ]);

    if (!this.isNoteVisibleToActor(note, actor, friendIds, blockedUsers)) {
      throw new NotFoundError("This AirNote could not be found or has expired.");
    }

    if (options.requireActiveStatus && note.status !== "active") {
      throw new ForbiddenError("This AirNote is currently hidden.");
    }

    const distanceM = Math.round(haversineMeters(coords.lat, coords.lng, note.lat, note.lng));
    const graceM = effectiveAccuracyGrace(coords.accuracyM);
    if (!isMine && !isAdmin && distanceM > note.radius_m + graceM) {
      throw new ForbiddenError("Move inside this AirNote's radius to unlock and interact.", {
        code: "PROXIMITY_REQUIRED",
        distanceM,
        radiusM: note.radius_m,
      });
    }

    return { note, distanceM, isMine, isAdmin };
  }

  async listNearby(
    actor: AirNotesActor | null,
    input: AirNotesNearbyInput,
  ): Promise<AirNotesNearbyOutput> {
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const discoveryRadiusKm = input.discoveryRadiusKm ?? DEFAULT_DISCOVERY_RADIUS_KM;
    const discoveryMeters = Math.round(discoveryRadiusKm * 1000);
    const bbox = computeBoundingBox(
      input.lat,
      input.lng,
      discoveryRadiusKm + AIRNOTE_MAX_RADIUS_M / 1000,
    );
    const isAdmin = actor?.role === "admin";
    const graceM = effectiveAccuracyGrace(input.accuracyM);

    const [candidates, friendIds, blockedUsers] = await Promise.all([
      this.repo.listNearbyCandidates({
        ...bbox,
        viewerUserId: actor?.userId ?? null,
        includeHidden: isAdmin,
        nowIso,
      }),
      actor ? this.repo.findFriendUserIds(actor.userId) : Promise.resolve(new Set<string>()),
      this.getBlockedUsers(actor),
    ]);

    const filterMode = input.visibilityFilter ?? "all";
    const items: AirNoteDto[] = [];

    for (const row of candidates) {
      if (!this.isNoteVisibleToActor(row, actor, friendIds, blockedUsers)) continue;

      const isMine = actor !== null && row.author_user_id === actor.userId;
      if (filterMode === "public" && row.visibility !== "public") continue;
      if (filterMode === "friends" && row.visibility !== "friends") continue;
      if (filterMode === "mine" && !isMine) continue;

      const distanceM = Math.round(haversineMeters(input.lat, input.lng, row.lat, row.lng));
      if (distanceM > Math.max(discoveryMeters, row.radius_m + graceM)) continue;

      const unlocked = isMine || isAdmin || distanceM <= row.radius_m + graceM;
      items.push(
        mapRowToDto(row, {
          viewerUserId: actor?.userId ?? null,
          distanceM,
          unlocked,
        }),
      );
    }

    const sortMode = input.sort ?? "nearest";
    items.sort((a, b) => {
      if (sortMode === "recent") {
        return b.createdAt - a.createdAt;
      }
      if (sortMode === "top") {
        if (b.score !== a.score) return b.score - a.score;
        return (a.distanceM ?? 0) - (b.distanceM ?? 0);
      }
      const distDiff = (a.distanceM ?? 0) - (b.distanceM ?? 0);
      if (distDiff !== 0) return distDiff;
      return b.createdAt - a.createdAt;
    });

    const sliced = items.slice(0, input.limit ?? 50);
    const unlockedCount = sliced.filter((n) => n.unlocked).length;

    return {
      notes: sliced,
      canCreate: actor !== null,
      canModerate: isAdmin,
      unlockedCount,
      lockedCount: sliced.length - unlockedCount,
    };
  }

  async listMine(actor: AirNotesActor): Promise<AirNotesMineOutput> {
    const nowIso = new Date(this.now()).toISOString();
    const rows = await this.repo.listByAuthor(actor.userId, nowIso);
    return {
      notes: rows.map((row) =>
        mapRowToDto(row, {
          viewerUserId: actor.userId,
          distanceM: null,
          unlocked: true,
        }),
      ),
    };
  }

  async create(actor: AirNotesActor, input: AirNoteCreateInput): Promise<AirNoteCreateOutput> {
    const bodyCheck = validateTextNoLinks(input.body);
    if (!bodyCheck.ok) {
      throw new ValidationError(bodyCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const cleanPlaceLabel = input.placeLabel?.trim() || null;
    if (cleanPlaceLabel) {
      const labelCheck = validateTextNoLinks(cleanPlaceLabel);
      if (!labelCheck.ok) {
        throw new ValidationError(labelCheck.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }

    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const activeCount = await this.repo.countActiveByAuthor(actor.userId, nowIso);
    if (activeCount >= MAX_ACTIVE_AIRNOTES_PER_USER) {
      throw new ValidationError(
        `You can have up to ${MAX_ACTIVE_AIRNOTES_PER_USER} active AirNotes at a time. Delete older ones first.`,
      );
    }

    const radiusM = Math.max(
      AIRNOTE_MIN_RADIUS_M,
      Math.min(AIRNOTE_MAX_RADIUS_M, input.radiusM ?? 100),
    );
    const expiresInDays = Math.max(
      1,
      Math.min(AIRNOTE_MAX_EXPIRY_DAYS, input.expiresInDays ?? AIRNOTE_DEFAULT_EXPIRY_DAYS),
    );
    const expiresAtIso = new Date(nowMs + expiresInDays * DAY_MS).toISOString();

    const created = await this.repo.createNote({
      authorUserId: actor.userId,
      authorDeviceId: actor.deviceId ?? null,
      visibility: input.visibility ?? "public",
      body: input.body.trim(),
      placeLabel: cleanPlaceLabel,
      lat: input.lat,
      lng: input.lng,
      radiusM,
      expiresAtIso,
    });

    return {
      note: mapRowToDto(created, {
        viewerUserId: actor.userId,
        distanceM: 0,
        unlocked: true,
      }),
    };
  }

  async editNote(actor: AirNotesActor, input: AirNoteEditInput): Promise<AirNoteEditOutput> {
    const bodyCheck = validateTextNoLinks(input.body);
    if (!bodyCheck.ok) {
      throw new ValidationError(bodyCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const nowMs = this.now();
    const existing = await this.repo.findNoteById(input.airNoteId, actor.userId);
    if (!existing || existing.status === "removed" || Date.parse(existing.expires_at) <= nowMs) {
      throw new NotFoundError("This AirNote has already expired or been removed.");
    }
    if (existing.author_user_id !== actor.userId) {
      throw new ForbiddenError("Only the creator of this AirNote can edit it.");
    }

    let nextPlaceLabel = existing.place_label;
    if (input.placeLabel !== undefined) {
      const cleaned = input.placeLabel === null ? null : input.placeLabel.trim() || null;
      if (cleaned) {
        const labelCheck = validateTextNoLinks(cleaned);
        if (!labelCheck.ok) {
          throw new ValidationError(labelCheck.message, { code: LINK_NOT_ALLOWED_CODE });
        }
      }
      nextPlaceLabel = cleaned;
    }

    const nextVisibility = input.visibility ?? existing.visibility;
    const nextRadiusM =
      input.radiusM !== undefined
        ? Math.max(AIRNOTE_MIN_RADIUS_M, Math.min(AIRNOTE_MAX_RADIUS_M, input.radiusM))
        : existing.radius_m;

    const updated = await this.repo.updateNote({
      airNoteId: input.airNoteId,
      body: input.body.trim(),
      placeLabel: nextPlaceLabel,
      visibility: nextVisibility,
      radiusM: nextRadiusM,
      editedAtIso: new Date(nowMs).toISOString(),
      viewerUserId: actor.userId,
    });
    if (!updated) {
      throw new NotFoundError("AirNote not found.");
    }

    return {
      note: mapRowToDto(updated, {
        viewerUserId: actor.userId,
        distanceM: null,
        unlocked: true,
      }),
    };
  }

  async renew(actor: AirNotesActor, input: AirNoteRenewInput): Promise<AirNoteRenewOutput> {
    const nowMs = this.now();
    const existing = await this.repo.findNoteById(input.airNoteId, actor.userId);
    if (!existing || existing.status === "removed" || Date.parse(existing.expires_at) <= nowMs) {
      throw new NotFoundError("This AirNote has already expired or been removed.");
    }
    if (existing.author_user_id !== actor.userId) {
      throw new ForbiddenError("Only the creator of this AirNote can renew it.");
    }

    const expiresInDays = Math.max(
      1,
      Math.min(AIRNOTE_MAX_EXPIRY_DAYS, input.expiresInDays ?? AIRNOTE_DEFAULT_EXPIRY_DAYS),
    );
    const nextExpiryIso = new Date(nowMs + expiresInDays * DAY_MS).toISOString();
    const updated = await this.repo.renewNote(input.airNoteId, nextExpiryIso, actor.userId);
    if (!updated) {
      throw new NotFoundError("This AirNote could not be renewed.");
    }

    return {
      note: mapRowToDto(updated, {
        viewerUserId: actor.userId,
        distanceM: null,
        unlocked: true,
      }),
    };
  }

  async delete(actor: AirNotesActor, input: AirNoteDeleteInput): Promise<AirNoteDeleteOutput> {
    const existing = await this.repo.findNoteById(input.airNoteId, actor.userId);
    if (!existing) {
      throw new NotFoundError("AirNote not found.");
    }
    if (existing.author_user_id !== actor.userId && actor.role !== "admin") {
      throw new ForbiddenError("You can only delete your own AirNotes.");
    }
    await this.repo.deleteNote(input.airNoteId);
    return { ok: true, airNoteId: input.airNoteId };
  }

  async vote(actor: AirNotesActor, input: AirNoteVoteInput): Promise<AirNoteVoteOutput> {
    await this.resolveAccessibleNote(
      actor,
      input.airNoteId,
      { lat: input.lat, lng: input.lng, accuracyM: input.accuracyM },
      { requireActiveStatus: true },
    );

    const res = await this.repo.setVote({
      airNoteId: input.airNoteId,
      userId: actor.userId,
      value: input.value,
    });
    if (!res) {
      throw new NotFoundError("AirNote not found.");
    }

    return {
      ok: true,
      airNoteId: input.airNoteId,
      ...res,
    };
  }

  async listComments(
    actor: AirNotesActor | null,
    input: AirNoteCommentsListInput,
  ): Promise<AirNoteCommentsListOutput> {
    const { isAdmin } = await this.resolveAccessibleNote(actor, input.airNoteId, {
      lat: input.lat,
      lng: input.lng,
      accuracyM: input.accuracyM,
    });

    const [rows, blockedUsers] = await Promise.all([
      this.repo.listComments({
        airNoteId: input.airNoteId,
        includeHidden: isAdmin,
      }),
      this.getBlockedUsers(actor),
    ]);

    return {
      comments: rows
        .filter((r) => !blockedUsers.has(r.author_user_id))
        .map((r) => mapCommentRowToDto(r, actor?.userId ?? null)),
      canComment: actor !== null,
      canModerate: isAdmin,
    };
  }

  async addComment(
    actor: AirNotesActor,
    input: AirNoteCommentCreateInput,
  ): Promise<AirNoteCommentCreateOutput> {
    const textCheck = validateTextNoLinks(input.body);
    if (!textCheck.ok) {
      throw new ValidationError(textCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    await this.resolveAccessibleNote(
      actor,
      input.airNoteId,
      { lat: input.lat, lng: input.lng, accuracyM: input.accuracyM },
      { requireActiveStatus: true },
    );

    const { comment, commentsCount } = await this.repo.createComment({
      airNoteId: input.airNoteId,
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
    actor: AirNotesActor,
    input: AirNoteCommentEditInput,
  ): Promise<AirNoteCommentEditOutput> {
    const textCheck = validateTextNoLinks(input.body);
    if (!textCheck.ok) {
      throw new ValidationError(textCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const comment = await this.repo.findCommentById(input.commentId);
    if (!comment || comment.status !== "active") {
      throw new NotFoundError("Comment not found.");
    }
    if (comment.author_user_id !== actor.userId) {
      throw new ForbiddenError("You can only edit your own comments.");
    }

    const note = await this.repo.findNoteById(comment.air_note_id, actor.userId);
    if (!note || note.status === "removed" || Date.parse(note.expires_at) <= this.now()) {
      throw new NotFoundError("This AirNote could not be found or has expired.");
    }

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
    actor: AirNotesActor,
    input: AirNoteModerateInput,
  ): Promise<AirNoteModerateOutput> {
    if (actor.role !== "admin") {
      throw new ForbiddenError("Only platform admins can moderate AirNotes.");
    }

    if (input.action === "hide_note" || input.action === "delete_note") {
      const note = await this.repo.findNoteById(input.targetId, actor.userId);
      if (!note) throw new NotFoundError("AirNote not found.");
      if (input.action === "hide_note") {
        await this.repo.setNoteStatus(input.targetId, "hidden");
      } else {
        await this.repo.deleteNote(input.targetId);
      }
      return { ok: true, action: input.action, targetId: input.targetId };
    }

    const comment = await this.repo.findCommentById(input.targetId);
    if (!comment) throw new NotFoundError("Comment not found.");
    if (input.action === "hide_comment") {
      await this.repo.setCommentStatus(input.targetId, "hidden");
    } else {
      await this.repo.deleteComment(input.targetId);
    }
    return { ok: true, action: input.action, targetId: input.targetId };
  }
}
