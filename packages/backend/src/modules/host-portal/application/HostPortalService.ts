import {
  LINK_NOT_ALLOWED_CODE,
  validateTextNoLinks,
  type HostOrgUpsertInput,
  type HostOrgUpsertOutput,
  type HostOrganizationDto,
  type HostPortalFeedListInput,
  type HostPortalFeedListOutput,
  type HostPortalFeedModerateInput,
  type HostPortalFeedModerateOutput,
  type HostPortalOfferDeleteInput,
  type HostPortalOfferUpsertInput,
  type HostPortalSpaceClearInput,
  type HostPortalSpaceClearOutput,
  type HostPortalSpaceCreateInput,
  type HostPortalSpaceCreateOutput,
  type HostPortalSpaceDeleteInput,
  type HostPortalSpaceSettingsInput,
  type HostPortalSpaceSettingsOutput,
  type HostPortalSpaceToggleInput,
  type HostPortalSpacesListOutput,
  type PoolOfferDto,
  type RadarPoolSummaryDto,
  type SpaceFeedPostDto,
  type SpaceOfferDeleteOutput,
  type SpaceOfferUpsertOutput,
} from "@dropnote/contracts";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../kernel/errors";
import {
  CHECKIN_ACTIVE_WINDOW_MS,
  mapOfferRowToDto,
  type RadarSpaceOfferRow,
  type RadarSpaceRecord,
} from "../../radar";
import type { SpaceFeedPostRow, SpaceFeedRepository } from "../../space-feed";
import type {
  HostOrganizationRow,
  HostPortalRepository,
} from "../ports/HostPortalRepository";

export interface HostPortalServiceDeps {
  repo: HostPortalRepository;
  spaceFeedRepo?: SpaceFeedRepository;
  now?: () => number;
}

const DEFAULT_CHECKIN_TTL_MINUTES = 180;

const RESERVED_SHORT_IDS = new Set([
  "open",
  "all",
  "host",
  "admin",
  "portal",
  "console",
  "api",
  "spaces",
  "airnotes",
]);

function mapOrgRowToDto(row: HostOrganizationRow): HostOrganizationDto {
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

function mapSpaceRowToSummary(
  space: RadarSpaceRecord,
  liveVisitors: number,
  offerRows: RadarSpaceOfferRow[],
): RadarPoolSummaryDto {
  const offers: PoolOfferDto[] = offerRows.map(mapOfferRowToDto);
  const primaryOffer =
    offers.find((o) => o.active && o.triggerType === "pair_match") ??
    offers.find((o) => o.active) ??
    offers[0];
  return {
    id: space.short_id,
    dbId: space.id,
    name: space.name,
    category: space.category || "cafe",
    blurb: space.description || "",
    hostedByMe: true,
    active: Boolean(space.active),
    createdAt: Date.parse(space.created_at),
    liveVisitors,
    lat: space.lat,
    lng: space.lng,
    radiusM: space.radius_m ?? 300,
    discoverableOnMap: space.discoverable_on_map ?? true,
    requirePreapproval: space.require_preapproval ?? false,
    feedPaused: space.feed_paused ?? false,
    checkinTtlMinutes: space.checkin_ttl_minutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
    endsAt: space.ends_at ?? null,
    offer: primaryOffer,
    offers: offers.length > 0 ? offers : undefined,
  };
}

function mapPostRow(row: SpaceFeedPostRow): SpaceFeedPostDto {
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
    status: row.status,
    pinned: row.pinned,
    upvotes: row.upvotes,
    downvotes: row.downvotes,
    score: row.score,
    myVote: 0,
    commentsCount: row.comments_count,
    expiresAt: Date.parse(row.expires_at),
    createdAt: Date.parse(row.created_at),
  };
}

export class HostPortalService {
  private readonly repo: HostPortalRepository;
  private readonly spaceFeedRepo?: SpaceFeedRepository;
  private readonly now: () => number;

  constructor(deps: HostPortalServiceDeps) {
    this.repo = deps.repo;
    this.spaceFeedRepo = deps.spaceFeedRepo;
    this.now = deps.now ?? (() => Date.now());
  }

  private async requireActiveOrg(hostUserId: string): Promise<HostOrganizationRow> {
    const org = await this.repo.findOrgByHostUserId(hostUserId);
    if (!org) {
      throw new ForbiddenError("Complete your business profile before managing Spaces.", {
        code: "ORG_PROFILE_REQUIRED",
      });
    }
    if (org.verification_status === "suspended") {
      throw new ForbiddenError(
        "Your venue organization is currently suspended by DropNote Console.",
        { code: "ORG_SUSPENDED" },
      );
    }
    return org;
  }

  private async requireOwnedSpace(
    hostUserId: string,
    shortId: string,
  ): Promise<{ org: HostOrganizationRow; space: RadarSpaceRecord }> {
    const org = await this.requireActiveOrg(hostUserId);
    const space = await this.repo.findOrgSpaceByShortId(org.id, shortId);
    if (!space) {
      throw new NotFoundError("Space not found for your business organization.");
    }
    return { org, space };
  }

  async getOrgByHostUser(hostUserId: string): Promise<HostOrganizationDto | null> {
    const row = await this.repo.findOrgByHostUserId(hostUserId);
    return row ? mapOrgRowToDto(row) : null;
  }

  async requireOrgOutput(hostUserId: string): Promise<HostOrgUpsertOutput> {
    const org = await this.requireActiveOrg(hostUserId);
    return { organization: mapOrgRowToDto(org) };
  }

  async upsertOrg(
    hostUserId: string,
    input: HostOrgUpsertInput,
  ): Promise<HostOrgUpsertOutput> {
    const existing = await this.repo.findOrgByHostUserId(hostUserId);
    if (existing?.verification_status === "suspended") {
      throw new ForbiddenError(
        "Your organization is suspended. Contact DropNote support to appeal.",
        { code: "ORG_SUSPENDED" },
      );
    }
    const nameCheck = validateTextNoLinks(input.businessName);
    if (!nameCheck.ok) {
      throw new ValidationError(nameCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }
    const saved = await this.repo.upsertOrg(hostUserId, input);
    return { organization: mapOrgRowToDto(saved) };
  }

  async listSpaces(hostUserId: string): Promise<HostPortalSpacesListOutput> {
    const orgRow = await this.repo.findOrgByHostUserId(hostUserId);
    if (!orgRow) {
      return { organization: null, spaces: [] };
    }
    const spaces = await this.repo.listOrgSpaces(orgRow.id);
    const spaceIds = spaces.map((s) => s.id);
    const nowMs = this.now();
    const nowIso = new Date(nowMs).toISOString();
    const sinceIso = new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString();

    const [offersMap, countsMap] = await Promise.all([
      this.repo.findOffersBySpaceIds(spaceIds),
      this.repo.countLiveCheckinsBySpaceIds(spaceIds, sinceIso, nowIso),
    ]);

    return {
      organization: mapOrgRowToDto(orgRow),
      spaces: spaces.map((sp) =>
        mapSpaceRowToSummary(
          sp,
          countsMap.get(sp.id) ?? 0,
          offersMap.get(sp.id) ?? [],
        ),
      ),
    };
  }

  async createSpace(
    hostUserId: string,
    input: HostPortalSpaceCreateInput,
  ): Promise<HostPortalSpaceCreateOutput> {
    const org = await this.requireActiveOrg(hostUserId);
    const cleanShortId = input.shortId.trim().toLowerCase();
    if (RESERVED_SHORT_IDS.has(cleanShortId)) {
      throw new ValidationError("That space code is reserved.");
    }
    const nameCheck = validateTextNoLinks(input.name);
    if (!nameCheck.ok) {
      throw new ValidationError(nameCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }
    const descCheck = validateTextNoLinks(input.description);
    if (!descCheck.ok) {
      throw new ValidationError(descCheck.message, { code: LINK_NOT_ALLOWED_CODE });
    }

    const space = await this.repo.createOrgSpace({
      orgId: org.id,
      hostPortalUserId: hostUserId,
      shortId: cleanShortId,
      name: input.name.trim(),
      category: input.category,
      description: input.description.trim(),
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      radiusM: input.radiusM ?? 300,
      discoverableOnMap: input.discoverableOnMap ?? true,
      requirePreapproval: input.requirePreapproval ?? false,
      checkinTtlMinutes: input.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
      endsAt: input.endsAt ?? null,
    });

    const offerRows: RadarSpaceOfferRow[] = [];
    if (input.offer) {
      const offer = await this.repo.upsertOffer(space.id, input.offer);
      offerRows.push(offer);
    }

    return { pool: mapSpaceRowToSummary(space, 0, offerRows) };
  }

  async updateSpaceSettings(
    hostUserId: string,
    input: HostPortalSpaceSettingsInput,
  ): Promise<HostPortalSpaceSettingsOutput> {
    if (input.name !== undefined) {
      const nameCheck = validateTextNoLinks(input.name);
      if (!nameCheck.ok) {
        throw new ValidationError(nameCheck.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }
    if (input.description !== undefined) {
      const descCheck = validateTextNoLinks(input.description);
      if (!descCheck.ok) {
        throw new ValidationError(descCheck.message, { code: LINK_NOT_ALLOWED_CODE });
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

    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    const updated = await this.repo.updateSpaceSettings(space.id, {
      name: input.name?.trim(),
      category: input.category,
      description: input.description?.trim(),
      lat: input.lat,
      lng: input.lng,
      radius_m: input.radiusM,
      discoverable_on_map: input.discoverableOnMap,
      require_preapproval: input.requirePreapproval,
      feed_paused: input.feedPaused,
      checkin_ttl_minutes: input.checkinTtlMinutes,
      ends_at: input.endsAt,
    });
    if (!updated) throw new NotFoundError("Space not found.");

    const nowMs = this.now();
    const [offersMap, countsMap] = await Promise.all([
      this.repo.findOffersBySpaceIds([space.id]),
      this.repo.countLiveCheckinsBySpaceIds(
        [space.id],
        new Date(nowMs - CHECKIN_ACTIVE_WINDOW_MS).toISOString(),
        new Date(nowMs).toISOString(),
      ),
    ]);

    return {
      ok: true,
      pool: mapSpaceRowToSummary(
        updated,
        countsMap.get(space.id) ?? 0,
        offersMap.get(space.id) ?? [],
      ),
    };
  }

  async clearSpace(
    hostUserId: string,
    input: HostPortalSpaceClearInput,
  ): Promise<HostPortalSpaceClearOutput> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    const res = await this.repo.clearSpace(space.id, new Date(this.now()).toISOString());
    return {
      ok: true,
      clearedCheckins: res.clearedCheckins,
      clearedPosts: res.clearedPosts,
    };
  }

  async toggleSpace(
    hostUserId: string,
    input: HostPortalSpaceToggleInput,
  ): Promise<{ ok: true }> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    await this.repo.setSpaceActive(space.id, input.active);
    if (!input.active) {
      await this.repo.clearSpace(space.id, new Date(this.now()).toISOString());
    }
    return { ok: true };
  }

  async deleteSpace(
    hostUserId: string,
    input: HostPortalSpaceDeleteInput,
  ): Promise<{ ok: true }> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    await this.repo.deleteSpace(space.id);
    return { ok: true };
  }

  async upsertOffer(
    hostUserId: string,
    input: HostPortalOfferUpsertInput,
  ): Promise<SpaceOfferUpsertOutput> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    for (const field of [input.offer.title, input.offer.discountLabel, input.offer.terms]) {
      const check = validateTextNoLinks(field);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: LINK_NOT_ALLOWED_CODE });
      }
    }
    const row = await this.repo.upsertOffer(space.id, input.offer);
    return { ok: true, offer: mapOfferRowToDto(row) };
  }

  async deleteOffer(
    hostUserId: string,
    input: HostPortalOfferDeleteInput,
  ): Promise<SpaceOfferDeleteOutput> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    await this.repo.deleteOffer(space.id, input.offerId);
    return { ok: true };
  }

  async listSpaceFeed(
    hostUserId: string,
    input: HostPortalFeedListInput,
  ): Promise<HostPortalFeedListOutput> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    if (!this.spaceFeedRepo) {
      return {
        posts: [],
        canPost: false,
        canModerate: true,
        feedPaused: Boolean(space.feed_paused),
        requirePreapproval: Boolean(space.require_preapproval),
        checkinStatus: "moderator",
      };
    }

    const rows = await this.spaceFeedRepo.listPosts({
      spaceId: space.id,
      viewerUserId: hostUserId,
      includePendingAll: input.includePending ?? true,
      sort: input.sort ?? "recent",
      limit: input.limit ?? 50,
      nowIso: new Date(this.now()).toISOString(),
    });

    return {
      posts: rows.map(mapPostRow),
      canPost: false,
      canModerate: true,
      feedPaused: Boolean(space.feed_paused),
      requirePreapproval: Boolean(space.require_preapproval),
      checkinStatus: "moderator",
    };
  }

  async moderateSpaceFeed(
    hostUserId: string,
    input: HostPortalFeedModerateInput,
  ): Promise<HostPortalFeedModerateOutput> {
    const { space } = await this.requireOwnedSpace(hostUserId, input.shortId);
    if (!this.spaceFeedRepo) {
      throw new NotFoundError("Feed moderation repository is unavailable.");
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
      const post = await this.spaceFeedRepo.findPostById(input.targetId, hostUserId);
      if (!post || post.space_id !== space.id) {
        throw new NotFoundError("Post not found in this Space.");
      }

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
          spaceId: space.id,
          userId: post.author_user_id,
          moderator: { actorType: "host", actorId: hostUserId },
          reason: input.reason,
          expiresAtIso,
        });
      } else if (input.action === "kick_author") {
        await this.spaceFeedRepo.kickUserCheckin(space.id, post.author_user_id);
        await this.spaceFeedRepo.updatePostStatus(post.id, "removed");
      }
      return { ok: true, action: input.action, targetId: input.targetId };
    }

    const comment = await this.spaceFeedRepo.findCommentById(input.targetId);
    if (!comment || comment.space_id !== space.id) {
      throw new NotFoundError("Comment not found in this Space.");
    }
    if (input.action === "hide_comment") {
      await this.spaceFeedRepo.updateCommentStatus(comment.id, "hidden");
    } else {
      await this.spaceFeedRepo.deleteComment(comment.id);
    }
    return { ok: true, action: input.action, targetId: input.targetId };
  }
}
