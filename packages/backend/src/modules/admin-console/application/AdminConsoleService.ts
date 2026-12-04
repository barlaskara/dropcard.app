import {
  LINK_NOT_ALLOWED_CODE,
  validateTextNoLinks,
  type AirNoteDto,
  type ConsoleAirNotesListOutput,
  type ConsoleAirNotesModerateInput,
  type ConsoleAuditLogsOutput,
  type ConsoleHostReviewInput,
  type ConsoleHostReviewOutput,
  type ConsoleHostsListInput,
  type ConsoleHostsListOutput,
  type ConsoleOpenFeedListOutput,
  type ConsoleOpenFeedModerateInput,
  type ConsoleOverviewOutput,
  type ConsoleSafetyReportsOutput,
  type ConsoleSpaceUpdateInput,
  type ConsoleSpaceUpdateOutput,
  type ConsoleSpacesListInput,
  type ConsoleSpacesListOutput,
  type ConsoleUserBanInput,
  type HostOrganizationDto,
  type HostVerificationStatusDto,
  type SpaceFeedPostDto,
} from "@dropnote/contracts";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../kernel/errors";
import type { AirNoteRow, AirNotesRepository } from "../../airnotes";
import type { HostOrganizationRow } from "../../host-portal";
import { CHECKIN_ACTIVE_WINDOW_MS } from "../../radar";
import type { SpaceFeedPostRow, SpaceFeedRepository } from "../../space-feed";
import type {
  AdminConsoleActor,
  AdminConsoleRepository,
} from "../ports/AdminConsoleRepository";

export interface AdminConsoleServiceDeps {
  repo: AdminConsoleRepository;
  spaceFeedRepo?: SpaceFeedRepository;
  airNotesRepo?: AirNotesRepository;
  now?: () => number;
}

function mapHostOrgRowToDto(row: HostOrganizationRow): HostOrganizationDto {
  return {
    id: row.id,
    ownerHostUserId: row.owner_host_user_id,
    businessName: row.business_name,
    businessType: row.business_type,
    addressLine: row.address_line,
    city: row.city,
    country: row.country,
    websiteUrl: row.website_url,
    contactPhone: row.contact_phone,
    taxOrRegId: row.tax_or_reg_id,
    planTier: row.plan_tier,
    subscriptionStatus: row.subscription_status,
    verificationStatus: row.verification_status,
    verifiedAt: row.verified_at ? Date.parse(row.verified_at) : null,
    verificationNote: row.verification_note,
    posProvider: row.pos_provider,
    erpExternalRef: row.erp_external_ref,
    createdAt: Date.parse(row.created_at),
    updatedAt: Date.parse(row.updated_at),
  };
}

function mapPostRowToDto(row: SpaceFeedPostRow): SpaceFeedPostDto {
  return {
    id: row.id,
    spaceId: row.space_id,
    shortId: row.short_id,
    authorDisplayHint: row.author_display_hint,
    authorAvatarSeed: row.author_avatar_seed,
    authorAvatarConfig: row.author_avatar_config,
    isMine: false,
    isHost: row.is_host,
    body: row.body,
    locationLabel: row.location_label ?? null,
    distanceKm: null,
    status: row.status,
    pinned: row.pinned,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    myVote: 0,
    commentsCount: row.comments_count,
    expiresAt: Date.parse(row.expires_at),
    editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

function mapAirNoteRowToDto(row: AirNoteRow): AirNoteDto {
  return {
    id: row.id,
    visibility: row.visibility,
    placeLabel: row.place_label,
    lat: row.lat,
    lng: row.lng,
    radiusM: row.radius_m,
    distanceM: null,
    unlocked: true,
    isMine: false,
    body: row.body,
    authorDisplayHint: row.author_display_hint,
    authorAvatarSeed: row.author_avatar_seed,
    authorAvatarConfig: row.author_avatar_config,
    status: row.status,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    myVote: 0,
    commentsCount: row.comments_count,
    expiresAt: Date.parse(row.expires_at),
    editedAt: row.edited_at ? Date.parse(row.edited_at) : null,
    createdAt: Date.parse(row.created_at),
  };
}

export class AdminConsoleService {
  private readonly repo: AdminConsoleRepository;
  private readonly spaceFeedRepo?: SpaceFeedRepository;
  private readonly airNotesRepo?: AirNotesRepository;
  private readonly now: () => number;

  constructor(deps: AdminConsoleServiceDeps) {
    this.repo = deps.repo;
    this.spaceFeedRepo = deps.spaceFeedRepo;
    this.airNotesRepo = deps.airNotesRepo;
    this.now = deps.now ?? (() => Date.now());
  }

  async getOverview(): Promise<ConsoleOverviewOutput> {
    return this.repo.getOverviewCounts(new Date(this.now()).toISOString());
  }

  async listHosts(input: ConsoleHostsListInput): Promise<ConsoleHostsListOutput> {
    const organizations = await this.repo.listHostOrganizations(input.status);
    return { organizations };
  }

  async reviewHost(
    admin: AdminConsoleActor,
    input: ConsoleHostReviewInput,
  ): Promise<ConsoleHostReviewOutput> {
    const existing = await this.repo.findHostOrganizationById(input.orgId);
    if (!existing) {
      throw new NotFoundError("Host organization not found.");
    }

    const nextStatus: HostVerificationStatusDto =
      input.action === "verify"
        ? "verified"
        : input.action === "suspend"
          ? "suspended"
          : "unverified";

    const verifiedAtIso = nextStatus === "verified" ? new Date(this.now()).toISOString() : null;
    const updated = await this.repo.updateHostOrganizationReview({
      orgId: input.orgId,
      status: nextStatus,
      note: input.note?.trim() || null,
      adminEmail: admin.email,
      verifiedAtIso,
    });
    if (!updated) throw new NotFoundError("Host organization not found.");

    if (nextStatus === "suspended") {
      await this.repo.pauseAllOrgSpaces(input.orgId);
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: `host_${input.action}`,
      targetType: "host_organization",
      targetId: input.orgId,
      reason: input.note?.trim() || null,
    });

    return {
      ok: true,
      organization: mapHostOrgRowToDto(updated),
    };
  }

  async listSpaces(input: ConsoleSpacesListInput): Promise<ConsoleSpacesListOutput> {
    const nowMs = this.now();
    const spaces = await this.repo.listSpaces({
      orgId: input.orgId,
      search: input.search,
      sinceIso: new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString(),
      nowIso: new Date(nowMs).toISOString(),
    });
    return { spaces };
  }

  async updateSpace(
    admin: AdminConsoleActor,
    input: ConsoleSpaceUpdateInput,
  ): Promise<ConsoleSpaceUpdateOutput> {
    if (input.name !== undefined) {
      const check = validateTextNoLinks(input.name);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }
    if (input.description !== undefined) {
      const check = validateTextNoLinks(input.description);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }
    if ((input.lat !== undefined) !== (input.lng !== undefined)) {
      throw new ValidationError("Provide both latitude and longitude or clear both.");
    }
    if (
      (input.lat === null && input.lng != null) ||
      (input.lng === null && input.lat != null)
    ) {
      throw new ValidationError("Provide both latitude and longitude or clear both.");
    }

    const existing = await this.repo.findSpaceById(input.spaceId);
    if (!existing) {
      throw new NotFoundError("Venue Space not found.");
    }
    if (existing.id === "open") {
      throw new ForbiddenError("The global Open Space cannot be edited as a venue.");
    }

    const nowMs = this.now();
    const updated = await this.repo.updateSpace(
      input.spaceId,
      {
        name: input.name?.trim(),
        category: input.category,
        description: input.description?.trim(),
        lat: input.lat,
        lng: input.lng,
        radius_m: input.radiusM,
        discoverable_on_map: input.discoverableOnMap,
        active: input.active,
        require_preapproval: input.requirePreapproval,
        feed_paused: input.feedPaused,
        checkin_ttl_minutes: input.checkinTtlMinutes,
        ends_at: input.endsAt,
      },
      {
        sinceIso: new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString(),
        nowIso: new Date(nowMs).toISOString(),
      },
    );
    if (!updated) {
      throw new NotFoundError("Venue Space not found.");
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "space_update",
      targetType: "space",
      targetId: input.spaceId,
      reason: input.reason?.trim() || null,
    });

    return { ok: true, space: updated };
  }

  async listOpenFeed(): Promise<ConsoleOpenFeedListOutput> {
    const rows = await this.repo.listOpenFeedPosts(new Date(this.now()).toISOString());
    return { posts: rows.map(mapPostRowToDto) };
  }

  async moderateOpenFeed(
    admin: AdminConsoleActor,
    input: ConsoleOpenFeedModerateInput,
  ): Promise<{ ok: true }> {
    if (!this.spaceFeedRepo) {
      throw new NotFoundError("Space feed repository is unavailable.");
    }

    if (
      input.action === "approve_post" ||
      input.action === "pin_post" ||
      input.action === "unpin_post" ||
      input.action === "hide_post" ||
      input.action === "delete_post" ||
      input.action === "mute_author" ||
      input.action === "kick_author"
    ) {
      const post = await this.spaceFeedRepo.findPostById(input.targetId, admin.adminUserId);
      if (!post) throw new NotFoundError("Open Space post not found.");
      if (input.action === "approve_post") {
        await this.spaceFeedRepo.updatePostStatus(post.id, "approved");
      } else if (input.action === "pin_post") {
        await this.spaceFeedRepo.setPostPinned(post.id, true);
      } else if (input.action === "unpin_post") {
        await this.spaceFeedRepo.setPostPinned(post.id, false);
      } else if (input.action === "hide_post") {
        await this.spaceFeedRepo.updatePostStatus(post.id, "hidden");
      } else if (input.action === "delete_post") {
        await this.spaceFeedRepo.deletePost(post.id);
      } else if (input.action === "mute_author") {
        const expiresAtIso = new Date(
          this.now() + (input.muteMinutes ?? 1440) * 60_000,
        ).toISOString();
        await this.spaceFeedRepo.upsertMute({
          spaceId: post.space_id,
          userId: post.author_user_id,
          moderator: { actorType: "admin", actorId: admin.adminUserId },
          reason: input.reason,
          expiresAtIso,
        });
      } else if (input.action === "kick_author") {
        await this.spaceFeedRepo.updatePostStatus(post.id, "removed");
      }
    } else {
      const comment = await this.spaceFeedRepo.findCommentById(input.targetId);
      if (!comment) throw new NotFoundError("Open Space comment not found.");
      if (input.action === "hide_comment") {
        await this.spaceFeedRepo.updateCommentStatus(comment.id, "hidden");
      } else {
        await this.spaceFeedRepo.deleteComment(comment.id);
      }
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: `open_feed_${input.action}`,
      targetType: "space_feed",
      targetId: input.targetId,
      reason: input.reason?.trim() || null,
    });

    return { ok: true };
  }

  async listPublicAirNotes(): Promise<ConsoleAirNotesListOutput> {
    const rows = await this.repo.listPublicAirNotes(new Date(this.now()).toISOString());
    return { notes: rows.map(mapAirNoteRowToDto) };
  }

  async moderateAirNote(
    admin: AdminConsoleActor,
    input: ConsoleAirNotesModerateInput,
  ): Promise<{ ok: true }> {
    if (!this.airNotesRepo) {
      throw new NotFoundError("AirNotes repository is unavailable.");
    }

    if (input.action === "hide_note" || input.action === "delete_note") {
      const note = await this.airNotesRepo.findNoteById(input.targetId, null);
      if (!note) throw new NotFoundError("AirNote not found.");
      if (input.action === "hide_note") {
        await this.airNotesRepo.setNoteStatus(note.id, "hidden");
      } else {
        await this.airNotesRepo.deleteNote(note.id);
      }
    } else {
      const comment = await this.airNotesRepo.findCommentById(input.targetId);
      if (!comment) throw new NotFoundError("AirNote comment not found.");
      if (input.action === "hide_comment") {
        await this.airNotesRepo.setCommentStatus(comment.id, "hidden");
      } else {
        await this.airNotesRepo.deleteComment(comment.id);
      }
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: `airnote_${input.action}`,
      targetType: "airnote",
      targetId: input.targetId,
      reason: input.reason?.trim() || null,
    });

    return { ok: true };
  }

  async listAbuseReports(): Promise<ConsoleSafetyReportsOutput> {
    const reports = await this.repo.listAbuseReports();
    return { reports };
  }

  async setUserBan(
    admin: AdminConsoleActor,
    input: ConsoleUserBanInput,
  ): Promise<{ ok: true }> {
    const suspend = input.action === "suspend";
    const ok = await this.repo.suspendOrUnbanConsumerUser({
      userId: input.userId,
      suspend,
      reason: input.reason?.trim() || null,
    });
    if (!ok) {
      throw new NotFoundError("Consumer user not found.");
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: suspend ? "user_suspend" : "user_unban",
      targetType: "user",
      targetId: input.userId,
      reason: input.reason?.trim() || null,
    });

    return { ok: true };
  }

  async listAuditLogs(): Promise<ConsoleAuditLogsOutput> {
    const logs = await this.repo.listAuditLogs();
    return { logs };
  }
}
