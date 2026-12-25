import {
  LINK_NOT_ALLOWED_CODE,
  normalizeAndValidateBusinessEmail,
  validateTextNoLinks,
  type AirNoteDto,
  type ConsoleAirNotesListOutput,
  type ConsoleAirNotesModerateInput,
  type ConsoleAuditLogsListInput,
  type ConsoleAuditLogsOutput,
  type ConsoleDeviceModerateInput,
  type ConsoleDeviceModerateOutput,
  type ConsoleDevicesCleanupInput,
  type ConsoleDevicesCleanupOutput,
  type ConsoleDevicesListInput,
  type ConsoleDevicesListOutput,
  type ConsoleEmailSettingKey,
  type ConsoleEmailSettingsGetOutput,
  type ConsoleEmailSettingsResetInput,
  type ConsoleEmailSettingsTestInput,
  type ConsoleEmailSettingsTestOutput,
  type ConsoleEmailSettingsUpdateInput,
  type ConsoleEmailSettingsUpdateOutput,
  type ConsoleEmailTemplateItemDto,
  type ConsoleEmailTemplatePreviewInput,
  type ConsoleEmailTemplatePreviewOutput,
  type ConsoleEmailTemplateResetInput,
  type ConsoleEmailTemplateTestSendInput,
  type ConsoleEmailTemplateTestSendOutput,
  type ConsoleEmailTemplateUpdateInput,
  type ConsoleEmailTemplateUpdateOutput,
  type ConsoleEmailTemplatesListOutput,
  type ConsoleHostReviewInput,
  type ConsoleHostReviewOutput,
  type ConsoleHostsListInput,
  type ConsoleHostsListOutput,
  type ConsoleOpenFeedListOutput,
  type ConsoleOpenFeedModerateInput,
  type ConsoleOperatorUpdateInput,
  type ConsoleOperatorUpdateOutput,
  type ConsoleOperatorsListOutput,
  type ConsoleOverviewOutput,
  type ConsolePrepareEmailInput,
  type ConsolePrepareEmailOutput,
  type ConsolePreviewSendEmailInput,
  type ConsolePreviewSendEmailOutput,
  type ConsoleSafetyReportsOutput,
  type ConsoleSendEmailInput,
  type ConsoleSendEmailOutput,
  type ConsoleSendEmailTemplateKey,
  type ConsoleSpaceUpdateInput,
  type ConsoleSpaceUpdateOutput,
  type ConsoleSpacesListInput,
  type ConsoleSpacesListOutput,
  type ConsoleUserBanInput,
  type ConsoleUsersListInput,
  type ConsoleUsersListOutput,
  type HostOrganizationDto,
  type HostVerificationStatusDto,
  type SpaceFeedPostDto,
} from "@dropnote/contracts";
import { encryptSettingSecret } from "../../../kernel/crypto";
import {
  EMAIL_TEMPLATE_SPECS,
  MANAGED_EMAIL_TEMPLATE_KEYS,
  NodemailerEmailAdapter,
  createEmailSenderFromConfig,
  getEmailTemplateTokenMeta,
  interpolateEmailTokens,
  renderAdminNoticeEmail,
  renderEnforcementNoticeEmail,
  renderManagedEmailTemplate,
  resolveManagedEmailTemplate,
  signUnsubscribeToken,
  validateEmailTemplateFields,
  type EmailSenderPort,
  type EmailTemplateFields,
  type EmailTemplateOverrideRecord,
  type ManagedEmailTemplateKey,
} from "../../../kernel/email";
import { ForbiddenError, NotFoundError, ValidationError } from "../../../kernel/errors";
import type { AirNoteRow, AirNotesRepository } from "../../airnotes";
import type { HostOrganizationRow } from "../../host-portal";
import { buildNormalizedAdminEmailSet, computeEmailHmac } from "../../identity";
import { CHECKIN_ACTIVE_WINDOW_MS } from "../../radar";
import type { SpaceFeedPostRow, SpaceFeedRepository } from "../../space-feed";
import {
  DEFAULT_SAFETY_APPEAL_EMAIL,
  resolveEffectiveEmailSettings,
  validateEmailAddressField,
  validateEmailFromField,
  validateSmtpHost,
  type EffectiveEmailEnvConfig,
} from "../domain/emailSettingsPolicy";
import type {
  AdminConsoleActor,
  AdminConsoleRepository,
  ConsoleConsumerEmailContext,
  ConsoleHostOrgEmailContext,
} from "../ports/AdminConsoleRepository";
import type {
  EmailSettingsRepository,
  EmailSettingUpsertEntry,
} from "../ports/EmailSettingsRepository";
import type { EmailTemplatesRepository } from "../ports/EmailTemplatesRepository";
import { sanitizeJobErrorMessage } from "./ScheduledJobsService";

export interface AdminConsoleServiceDeps {
  repo: AdminConsoleRepository;
  spaceFeedRepo?: SpaceFeedRepository;
  airNotesRepo?: AirNotesRepository;
  emailSender?: EmailSenderPort;
  emailTemplatesRepo?: EmailTemplatesRepository;
  emailSettingsRepo?: EmailSettingsRepository;
  emailEnvFallback?: EffectiveEmailEnvConfig;
  settingsEncryptionKeys?: readonly Buffer[];
  settingsEncryptionKeyConfigured?: boolean;
  isProduction?: boolean;
  getSafetyAppealEmail?: () => Promise<string>;
  appUrl?: string;
  adminEmails?: readonly string[];
  emailHmacPepper?: string;
  unsubscribeSecret?: string;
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
  private readonly emailSender?: EmailSenderPort;
  private readonly emailTemplatesRepo?: EmailTemplatesRepository;
  private readonly emailSettingsRepo?: EmailSettingsRepository;
  private readonly emailEnvFallback: EffectiveEmailEnvConfig;
  private readonly settingsEncryptionKeys: readonly Buffer[];
  private readonly settingsEncryptionKeyConfigured: boolean;
  private readonly isProduction: boolean;
  private readonly getSafetyAppealEmail?: () => Promise<string>;
  private readonly appUrl: string;
  private readonly adminEmailSet: Set<string>;
  private readonly emailHmacPepper: string;
  private readonly unsubscribeSecret: string;
  private readonly now: () => number;

  constructor(deps: AdminConsoleServiceDeps) {
    this.repo = deps.repo;
    this.spaceFeedRepo = deps.spaceFeedRepo;
    this.airNotesRepo = deps.airNotesRepo;
    this.emailSender = deps.emailSender;
    this.emailTemplatesRepo = deps.emailTemplatesRepo;
    this.emailSettingsRepo = deps.emailSettingsRepo;
    this.emailEnvFallback = deps.emailEnvFallback ?? {};
    this.settingsEncryptionKeys = deps.settingsEncryptionKeys ?? [];
    this.settingsEncryptionKeyConfigured = Boolean(deps.settingsEncryptionKeyConfigured);
    this.isProduction = Boolean(deps.isProduction);
    this.getSafetyAppealEmail = deps.getSafetyAppealEmail;
    this.appUrl = deps.appUrl ?? "https://dropnote.ch";
    this.adminEmailSet = buildNormalizedAdminEmailSet([...(deps.adminEmails ?? [])]);
    this.emailHmacPepper = deps.emailHmacPepper?.trim() || "dropnote-dev-only-email-hmac-pepper";
    this.unsubscribeSecret = deps.unsubscribeSecret?.trim() || "dropnote-dev-unsub-secret";
    this.now = deps.now ?? (() => Date.now());
  }

  private async resolveAppealEmail(): Promise<string> {
    if (this.getSafetyAppealEmail) {
      try {
        const val = (await this.getSafetyAppealEmail())?.trim();
        if (val) return val;
      } catch {
        // fallback below
      }
    }
    return this.emailEnvFallback.safetyAppealEmail?.trim() || DEFAULT_SAFETY_APPEAL_EMAIL;
  }

  async getOverview(): Promise<ConsoleOverviewOutput> {
    return this.repo.getOverviewCounts(new Date(this.now()).toISOString());
  }

  async listHosts(input: ConsoleHostsListInput): Promise<ConsoleHostsListOutput> {
    const organizations = await this.repo.listHostOrganizations(input.status, {
      search: input.search,
      limit: input.limit,
    });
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

    if (suspend && this.emailSender && this.repo.findConsumerUserEmailById) {
      try {
        const user = await this.repo.findConsumerUserEmailById(input.userId);
        if (user?.email) {
          const reason = input.reason?.trim() || "Account suspended by DropNote moderation.";
          const appealEmail = await this.resolveAppealEmail();
          const rendered = await resolveManagedEmailTemplate({
            key: "enforcement_notice",
            variables: { reason, appealEmail, appUrl: this.appUrl },
            templateStore: this.emailTemplatesRepo,
            fallback: () =>
              renderEnforcementNoticeEmail({
                reason,
                appealEmail,
                appUrl: this.appUrl,
              }),
          });
          await this.emailSender.send({
            to: user.email,
            subject: rendered.subject,
            text: rendered.text,
            html: rendered.html,
            category: "enforcement",
          });
        }
      } catch {
        // Non-fatal: ban state and audit log are already persisted.
      }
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

  private formatUnreadSummaryPhrase(
    unreadChatCount: number,
    pendingRequestCount: number,
  ): string {
    const chats = Math.max(0, Math.floor(unreadChatCount));
    const requests = Math.max(0, Math.floor(pendingRequestCount));
    const parts: string[] = [];
    if (chats > 0) parts.push(`${chats} unread chat${chats === 1 ? "" : "s"}`);
    if (requests > 0) parts.push(`${requests} pending request${requests === 1 ? "" : "s"}`);
    return parts.length > 0 ? parts.join(" and ") : "unread activity";
  }

  private assertTemplateAllowedForTarget(
    templateKey: string,
    targetType: "user" | "host_org",
  ): void {
    if (templateKey === "otp_login") {
      throw new ValidationError(
        "Login OTP codes cannot be resolved or sent manually from the Admin Console.",
        { code: "OTP_MANUAL_SEND_FORBIDDEN" },
      );
    }
    if (targetType === "user" && templateKey === "host_followup") {
      throw new ValidationError(
        "Host follow-up template can only be sent to a host organization.",
        { code: "INVALID_TEMPLATE_TARGET" },
      );
    }
    if (
      targetType === "host_org" &&
      (templateKey === "unread_reminder" ||
        templateKey === "welcome" ||
        templateKey === "passkey_changed" ||
        templateKey === "account_deleted")
    ) {
      throw new ValidationError(
        `Template "${templateKey}" is only available for consumer user accounts.`,
        { code: "INVALID_TEMPLATE_TARGET" },
      );
    }
  }

  private buildUnsubscribeUrlForUser(userId: string): string {
    const token = signUnsubscribeToken(userId, this.unsubscribeSecret);
    return `${this.appUrl}/api/email/unsubscribe?token=${encodeURIComponent(token)}`;
  }

  private async resolveRecipientEmailContext(
    targetType: "user" | "host_org",
    targetId: string,
  ): Promise<
    | { kind: "user"; email: string; user: ConsoleConsumerEmailContext }
    | { kind: "host_org"; email: string; org: ConsoleHostOrgEmailContext }
  > {
    if (targetType === "user") {
      if (this.repo.getConsumerEmailContext) {
        const ctx = await this.repo.getConsumerEmailContext(targetId);
        if (!ctx) throw new NotFoundError("Consumer user email not found.");
        return { kind: "user", email: ctx.email, user: ctx };
      }
      const basic = await this.repo.findConsumerUserEmailById?.(targetId);
      if (!basic?.email) throw new NotFoundError("Consumer user email not found.");
      return {
        kind: "user",
        email: basic.email,
        user: {
          id: basic.id,
          email: basic.email,
          emailVerified: true,
          bannedAt: null,
          banReason: null,
          strikeCount: 0,
          passkeyCount: 0,
          latestPasskeyName: null,
          emailRemindersEnabled: true,
          unreadChatCount: 0,
          pendingRequestCount: 0,
        },
      };
    }

    if (this.repo.getHostOrgEmailContext) {
      const ctx = await this.repo.getHostOrgEmailContext(targetId);
      if (!ctx) throw new NotFoundError("Host organization owner email not found.");
      return { kind: "host_org", email: ctx.ownerEmail, org: ctx };
    }
    const basic = await this.repo.findHostOrgOwnerEmailById?.(targetId);
    if (!basic?.email) throw new NotFoundError("Host organization owner email not found.");
    return {
      kind: "host_org",
      email: basic.email,
      org: {
        orgId: basic.orgId,
        businessName: basic.businessName,
        businessType: "other",
        city: null,
        country: "CH",
        planTier: "starter",
        subscriptionStatus: "trialing",
        verificationStatus: "unverified",
        verificationNote: null,
        spacesCount: 0,
        ownerEmail: basic.email,
      },
    };
  }

  private renderComposedTemplate(input: {
    templateKey: ConsoleSendEmailTemplateKey;
    subject: string;
    eyebrow?: string;
    heading?: string;
    bodyText: string;
    footerNote?: string | null;
    unsubscribeUrl?: string;
    defaultBusinessName?: string;
  }) {
    if (input.templateKey === "admin_notice" || input.templateKey === "host_followup") {
      const isHost = input.templateKey === "host_followup";
      const fallbackSubject =
        isHost && input.defaultBusinessName
          ? `DropNote Host Portal · ${input.defaultBusinessName}`
          : "Message from DropNote";
      const fallbackHeading =
        isHost && input.defaultBusinessName
          ? `Regarding ${input.defaultBusinessName}`
          : "Message from DropNote";
      return renderAdminNoticeEmail({
        subject: input.subject.trim() || fallbackSubject,
        heading: input.heading?.trim() || fallbackHeading,
        eyebrow: input.eyebrow?.trim() || (isHost ? "DropNote Host Portal" : "DropNote Team"),
        message: input.bodyText,
        appUrl: this.appUrl,
      });
    }

    const spec = EMAIL_TEMPLATE_SPECS[input.templateKey];
    const vars: Record<string, string> = {
      appUrl: this.appUrl,
      ...(input.templateKey === "unread_reminder" && input.unsubscribeUrl
        ? { unsubscribeUrl: input.unsubscribeUrl }
        : {}),
    };
    return renderManagedEmailTemplate(
      input.templateKey,
      {
        subject: input.subject.trim() || spec.defaults.subject,
        eyebrow: input.eyebrow?.trim() || spec.defaults.eyebrow,
        heading: input.heading?.trim() || spec.defaults.heading,
        bodyText: input.bodyText,
        footerNote:
          input.footerNote !== undefined ? (input.footerNote?.trim() || null) : spec.defaults.footerNote,
      },
      vars,
    );
  }

  async prepareEmailDraft(
    input: ConsolePrepareEmailInput,
  ): Promise<ConsolePrepareEmailOutput> {
    this.assertTemplateAllowedForTarget(input.templateKey, input.targetType);
    const recipientCtx = await this.resolveRecipientEmailContext(
      input.targetType,
      input.targetId,
    );
    const appealEmail = await this.resolveAppealEmail();
    const nowIso = new Date(this.now()).toISOString();
    const warnings: string[] = [];

    let recipientMeta: ConsolePrepareEmailOutput["recipient"];
    const resolvedVariables: Record<string, string> = { appUrl: this.appUrl };

    if (recipientCtx.kind === "user") {
      const u = recipientCtx.user;
      recipientMeta = {
        targetType: "user",
        targetId: u.id,
        email: u.email,
        displayLabel: u.email,
        statusBadge: u.bannedAt ? "suspended" : "active",
        summary: `${u.strikeCount} strike${u.strikeCount === 1 ? "" : "s"} · ${u.passkeyCount} passkey${u.passkeyCount === 1 ? "" : "s"} · ${u.unreadChatCount} unread chat${u.unreadChatCount === 1 ? "" : "s"} · ${u.pendingRequestCount} pending request${u.pendingRequestCount === 1 ? "" : "s"}`,
      };
      if (u.bannedAt && input.templateKey !== "enforcement_notice" && input.templateKey !== "account_deleted") {
        warnings.push("This consumer account is currently suspended.");
      }
      if (input.templateKey === "unread_reminder") {
        if (!u.emailRemindersEnabled) {
          warnings.push("This user has unread email reminders turned off in Account Settings.");
        }
        if (u.unreadChatCount === 0 && u.pendingRequestCount === 0) {
          warnings.push("This user currently has 0 unread chats and 0 pending requests.");
        }
      }
      resolvedVariables.timestampIso = nowIso;
      resolvedVariables.appealEmail = appealEmail;
      resolvedVariables.reason =
        u.banReason?.trim() || "Policy violation reviewed by DropNote Safety.";
      resolvedVariables.action = u.passkeyCount > 0 ? "added" : "removed";
      resolvedVariables.passkeyName = u.latestPasskeyName?.trim() || "Device Passkey";
      resolvedVariables.unreadChatCount = String(u.unreadChatCount);
      resolvedVariables.pendingRequestCount = String(u.pendingRequestCount);
      resolvedVariables.summaryPhrase = this.formatUnreadSummaryPhrase(
        u.unreadChatCount,
        u.pendingRequestCount,
      );
      resolvedVariables.unsubscribeUrl = this.buildUnsubscribeUrlForUser(u.id);
    } else {
      const o = recipientCtx.org;
      const location = [o.city, o.country].filter(Boolean).join(", ");
      recipientMeta = {
        targetType: "host_org",
        targetId: o.orgId,
        email: o.ownerEmail,
        displayLabel: o.businessName,
        statusBadge: o.verificationStatus,
        summary: `${o.planTier.toUpperCase()} (${o.subscriptionStatus}) · ${o.spacesCount} space${o.spacesCount === 1 ? "" : "s"}${location ? ` · ${location}` : ""}`,
      };
      if (o.verificationStatus === "suspended" && input.templateKey !== "enforcement_notice") {
        warnings.push("This host organization is currently suspended.");
      }
      resolvedVariables.appealEmail = appealEmail;
      resolvedVariables.reason =
        o.verificationNote?.trim() || "Host organization review by DropNote Safety.";
      resolvedVariables.businessName = o.businessName;
      resolvedVariables.verificationStatus = o.verificationStatus;
      resolvedVariables.planTier = o.planTier;
      resolvedVariables.spacesCount = String(o.spacesCount);
    }

    let isCustomizedTemplate = false;
    let draft: ConsolePrepareEmailOutput["draft"];

    if (input.templateKey === "admin_notice") {
      draft = {
        subject: "Notice from DropNote",
        eyebrow: "DropNote Team",
        heading: "Message from DropNote",
        bodyText: "Hello,\n\nWe are reaching out regarding your DropNote account.",
        footerNote: null,
      };
    } else if (input.templateKey === "host_followup") {
      const o = recipientCtx.kind === "host_org" ? recipientCtx.org : null;
      const location = o ? [o.city, o.country].filter(Boolean).join(", ") : "";
      draft = {
        subject: o
          ? `DropNote Host Portal · ${o.businessName}`
          : "DropNote Host Portal follow-up",
        eyebrow: "DropNote Host Portal",
        heading: o ? `Regarding ${o.businessName}` : "Host Portal follow-up",
        bodyText: o
          ? [
              `Hello ${o.businessName} team,`,
              `We are following up regarding your Host Portal organization (${o.verificationStatus}, ${o.planTier} plan, ${o.spacesCount} space${o.spacesCount === 1 ? "" : "s"}${location ? `, ${location}` : ""}).`,
              "Please reply if you have any questions or updated venue details.",
            ].join("\n\n")
          : "Hello,\n\nWe are following up regarding your Host Portal organization.",
        footerNote: null,
      };
    } else {
      const spec = EMAIL_TEMPLATE_SPECS[input.templateKey];
      const override = this.emailTemplatesRepo
        ? await this.emailTemplatesRepo.getOverride(input.templateKey).catch(() => null)
        : null;
      const validOverride =
        override && validateEmailTemplateFields(input.templateKey, override).ok ? override : null;
      isCustomizedTemplate = Boolean(validOverride);
      const baseFields = validOverride ?? spec.defaults;
      draft = {
        subject: interpolateEmailTokens(baseFields.subject, resolvedVariables).trim(),
        eyebrow: interpolateEmailTokens(baseFields.eyebrow, resolvedVariables).trim(),
        heading: interpolateEmailTokens(baseFields.heading, resolvedVariables).trim(),
        bodyText: interpolateEmailTokens(baseFields.bodyText, resolvedVariables).trim(),
        footerNote: baseFields.footerNote
          ? interpolateEmailTokens(baseFields.footerNote, resolvedVariables).trim() || null
          : null,
      };
    }

    const preview = this.renderComposedTemplate({
      templateKey: input.templateKey,
      subject: draft.subject,
      eyebrow: draft.eyebrow,
      heading: draft.heading,
      bodyText: draft.bodyText,
      footerNote: draft.footerNote,
      unsubscribeUrl: resolvedVariables.unsubscribeUrl,
      defaultBusinessName:
        recipientCtx.kind === "host_org" ? recipientCtx.org.businessName : undefined,
    });

    return {
      ok: true,
      recipient: recipientMeta,
      templateKey: input.templateKey,
      isCustomizedTemplate,
      draft,
      resolvedVariables,
      warnings,
      preview,
    };
  }

  async previewComposedEmail(
    input: ConsolePreviewSendEmailInput,
  ): Promise<ConsolePreviewSendEmailOutput> {
    this.assertTemplateAllowedForTarget(input.templateKey, input.targetType);
    const recipientCtx = await this.resolveRecipientEmailContext(
      input.targetType,
      input.targetId,
    );
    const unsubscribeUrl =
      input.templateKey === "unread_reminder" && recipientCtx.kind === "user"
        ? this.buildUnsubscribeUrlForUser(recipientCtx.user.id)
        : undefined;
    const preview = this.renderComposedTemplate({
      templateKey: input.templateKey,
      subject: input.subject,
      eyebrow: input.eyebrow,
      heading: input.heading,
      bodyText: input.bodyText,
      footerNote: input.footerNote,
      unsubscribeUrl,
      defaultBusinessName:
        recipientCtx.kind === "host_org" ? recipientCtx.org.businessName : undefined,
    });
    return {
      ok: true,
      recipientEmail: recipientCtx.email,
      subject: preview.subject,
      html: preview.html,
      text: preview.text,
    };
  }

  async sendEmail(
    admin: AdminConsoleActor,
    input: ConsoleSendEmailInput,
  ): Promise<ConsoleSendEmailOutput> {
    if (!this.emailSender) {
      throw new ValidationError("Email sender is not configured.");
    }
    this.assertTemplateAllowedForTarget(input.templateKey, input.targetType);

    const recipientCtx = await this.resolveRecipientEmailContext(
      input.targetType,
      input.targetId,
    );
    const recipientEmail = recipientCtx.email;
    const unsubscribeUrl =
      input.templateKey === "unread_reminder" && recipientCtx.kind === "user"
        ? this.buildUnsubscribeUrlForUser(recipientCtx.user.id)
        : undefined;

    const isLegacyEnforcementCall =
      input.templateKey === "enforcement_notice" &&
      !input.subject?.trim() &&
      !input.eyebrow?.trim() &&
      !input.heading?.trim();

    const rendered = isLegacyEnforcementCall
      ? await (async () => {
          const appealEmail = await this.resolveAppealEmail();
          return resolveManagedEmailTemplate({
            key: "enforcement_notice",
            variables: {
              reason: input.message,
              appealEmail,
              appUrl: this.appUrl,
            },
            templateStore: this.emailTemplatesRepo,
            fallback: () =>
              renderEnforcementNoticeEmail({
                reason: input.message,
                appealEmail,
                appUrl: this.appUrl,
              }),
          });
        })()
      : this.renderComposedTemplate({
          templateKey: input.templateKey,
          subject: input.subject ?? "",
          eyebrow: input.eyebrow,
          heading: input.heading,
          bodyText: input.message,
          footerNote: input.footerNote,
          unsubscribeUrl,
          defaultBusinessName:
            recipientCtx.kind === "host_org" ? recipientCtx.org.businessName : undefined,
        });

    const headers =
      input.templateKey === "unread_reminder" && unsubscribeUrl
        ? {
            "List-Unsubscribe": `<${unsubscribeUrl}>`,
            "List-Unsubscribe-Post": "List-Unsubscribe=One-Click",
          }
        : undefined;

    const sendRes = await this.emailSender.send({
      to: recipientEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      category: "admin_manual",
      headers,
    });

    const messageId =
      sendRes && typeof sendRes === "object" && typeof sendRes.messageId === "string"
        ? sendRes.messageId
        : null;

    // Metadata only — NEVER store email body/HTML in PostgreSQL.
    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_sent",
      targetType: input.targetType,
      targetId: input.targetId,
      reason: input.reason?.trim() || input.templateKey,
      metadata: {
        templateKey: input.templateKey,
        provider: this.emailSender.providerName,
        messageId,
      },
    });

    return { ok: true, messageId };
  }

  private buildTemplateSampleVariables(
    key: ManagedEmailTemplateKey,
    appealEmail?: string,
  ): Record<string, string> {
    const spec = EMAIL_TEMPLATE_SPECS[key];
    return {
      ...spec.sampleVariables,
      appUrl: this.appUrl,
      ...(key === "enforcement_notice" && appealEmail ? { appealEmail } : {}),
    };
  }

  private buildEmailTemplateItem(
    key: ManagedEmailTemplateKey,
    override: EmailTemplateOverrideRecord | null,
    appealEmail?: string,
  ): ConsoleEmailTemplateItemDto {
    const spec = EMAIL_TEMPLATE_SPECS[key];
    const fields: EmailTemplateFields = override
      ? {
          subject: override.subject,
          eyebrow: override.eyebrow,
          heading: override.heading,
          bodyText: override.bodyText,
          footerNote: override.footerNote,
        }
      : spec.defaults;
    const sampleVars = this.buildTemplateSampleVariables(key, appealEmail);
    const preview = renderManagedEmailTemplate(key, fields, sampleVars);
    return {
      key,
      label: spec.label,
      description: spec.description,
      isCustomized: Boolean(override),
      requiredTokens: [...spec.requiredTokens],
      allowedTokens: [...spec.allowedTokens],
      forbiddenTokens: [...spec.forbiddenTokens],
      tokenMeta: getEmailTemplateTokenMeta(key, sampleVars),
      subject: fields.subject,
      eyebrow: fields.eyebrow,
      heading: fields.heading,
      bodyText: fields.bodyText,
      footerNote: fields.footerNote,
      defaults: { ...spec.defaults },
      updatedByEmail: override?.updatedByEmail ?? null,
      updatedAt: override?.updatedAt ?? null,
      previewSubject: preview.subject,
      previewHtml: preview.html,
      previewText: preview.text,
    };
  }

  async listEmailTemplates(): Promise<ConsoleEmailTemplatesListOutput> {
    const [overrides, appealEmail] = await Promise.all([
      this.emailTemplatesRepo ? this.emailTemplatesRepo.listOverrides() : Promise.resolve([]),
      this.resolveAppealEmail(),
    ]);
    const byKey = new Map(overrides.map((o) => [o.templateKey, o]));
    return {
      templates: MANAGED_EMAIL_TEMPLATE_KEYS.map((key) =>
        this.buildEmailTemplateItem(key, byKey.get(key) ?? null, appealEmail),
      ),
    };
  }

  async updateEmailTemplate(
    admin: AdminConsoleActor,
    input: ConsoleEmailTemplateUpdateInput,
  ): Promise<ConsoleEmailTemplateUpdateOutput> {
    if (!this.emailTemplatesRepo) {
      throw new NotFoundError("Email templates repository is unavailable.");
    }
    const fields: EmailTemplateFields = {
      subject: input.subject.trim(),
      eyebrow: input.eyebrow.trim(),
      heading: input.heading.trim(),
      bodyText: input.bodyText.trim(),
      footerNote: input.footerNote?.trim() || null,
    };
    const validation = validateEmailTemplateFields(input.key, fields);
    if (!validation.ok) {
      throw new ValidationError(validation.message, { code: "INVALID_EMAIL_TEMPLATE" });
    }
    const [saved, appealEmail] = await Promise.all([
      this.emailTemplatesRepo.upsertOverride(input.key, fields, admin.email),
      this.resolveAppealEmail(),
    ]);
    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_template_updated",
      targetType: "email_template",
      targetId: input.key,
      reason: "Updated template override",
      metadata: { key: input.key },
    });
    return {
      ok: true,
      template: this.buildEmailTemplateItem(input.key, saved, appealEmail),
    };
  }

  async resetEmailTemplate(
    admin: AdminConsoleActor,
    input: ConsoleEmailTemplateResetInput,
  ): Promise<ConsoleEmailTemplateUpdateOutput> {
    if (!this.emailTemplatesRepo) {
      throw new NotFoundError("Email templates repository is unavailable.");
    }
    await this.emailTemplatesRepo.deleteOverride(input.key);
    const appealEmail = await this.resolveAppealEmail();
    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_template_reset",
      targetType: "email_template",
      targetId: input.key,
      reason: "Reset template to built-in default",
      metadata: { key: input.key },
    });
    return {
      ok: true,
      template: this.buildEmailTemplateItem(input.key, null, appealEmail),
    };
  }

  async previewEmailTemplate(
    input: ConsoleEmailTemplatePreviewInput,
  ): Promise<ConsoleEmailTemplatePreviewOutput> {
    const fields: EmailTemplateFields = {
      subject: input.subject.trim(),
      eyebrow: input.eyebrow.trim(),
      heading: input.heading.trim(),
      bodyText: input.bodyText.trim(),
      footerNote: input.footerNote?.trim() || null,
    };
    const validation = validateEmailTemplateFields(input.key, fields);
    if (!validation.ok) {
      throw new ValidationError(validation.message, { code: "INVALID_EMAIL_TEMPLATE" });
    }
    const appealEmail =
      input.key === "enforcement_notice" ? await this.resolveAppealEmail() : undefined;
    const preview = renderManagedEmailTemplate(
      input.key,
      fields,
      this.buildTemplateSampleVariables(input.key, appealEmail),
    );
    return {
      ok: true,
      subject: preview.subject,
      html: preview.html,
      text: preview.text,
    };
  }

  async testSendEmailTemplate(
    admin: AdminConsoleActor,
    input: ConsoleEmailTemplateTestSendInput,
  ): Promise<ConsoleEmailTemplateTestSendOutput> {
    if (!this.emailSender) {
      throw new ValidationError("Email sender is not configured.");
    }
    const fields: EmailTemplateFields = {
      subject: input.subject.trim(),
      eyebrow: input.eyebrow.trim(),
      heading: input.heading.trim(),
      bodyText: input.bodyText.trim(),
      footerNote: input.footerNote?.trim() || null,
    };
    const validation = validateEmailTemplateFields(input.key, fields);
    if (!validation.ok) {
      throw new ValidationError(validation.message, { code: "INVALID_EMAIL_TEMPLATE" });
    }
    const appealEmail =
      input.key === "enforcement_notice" ? await this.resolveAppealEmail() : undefined;
    const rendered = renderManagedEmailTemplate(
      input.key,
      fields,
      this.buildTemplateSampleVariables(input.key, appealEmail),
    );
    const sendRes = await this.emailSender.send({
      to: admin.email,
      subject: `[TEST] ${rendered.subject}`,
      html: rendered.html,
      text: rendered.text,
      category: "admin_manual",
      skipAuditBcc: true,
    });
    const messageId =
      sendRes && typeof sendRes === "object" && typeof sendRes.messageId === "string"
        ? sendRes.messageId
        : null;

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_template_test_sent",
      targetType: "email_template",
      targetId: input.key,
      reason: "Sent template test email to operator",
      metadata: {
        key: input.key,
        provider: this.emailSender.providerName,
        messageId,
      },
    });

    return {
      ok: true,
      sentTo: admin.email,
      provider: this.emailSender.providerName,
      messageId,
    };
  }

  async listAuditLogs(input?: ConsoleAuditLogsListInput): Promise<ConsoleAuditLogsOutput> {
    const logs = await this.repo.listAuditLogs(input);
    return { logs };
  }

  async listConsumerUsers(input: ConsoleUsersListInput): Promise<ConsoleUsersListOutput> {
    if (!this.repo.listConsumerUsers) {
      throw new NotFoundError("Consumer user lookup is unavailable.");
    }
    const users = await this.repo.listConsumerUsers({
      search: input.search,
      status: input.status ?? "all",
      limit: input.limit ?? 50,
    });
    return { users };
  }

  async listDevices(input: ConsoleDevicesListInput): Promise<ConsoleDevicesListOutput> {
    if (!this.repo.listDevices) {
      throw new NotFoundError("Device management is unavailable.");
    }
    const devices = await this.repo.listDevices({
      search: input.search,
      filter: input.filter ?? "all",
      idleDays: input.idleDays ?? 30,
      limit: input.limit ?? 50,
    });
    return { devices };
  }

  async moderateDevice(
    admin: AdminConsoleActor,
    input: ConsoleDeviceModerateInput,
  ): Promise<ConsoleDeviceModerateOutput> {
    if (!this.repo.moderateDevice) {
      throw new NotFoundError("Device moderation is unavailable.");
    }
    const freezeChats = Boolean(input.freezeChats && input.action === "revoke");
    const reason = input.reason?.trim() || null;
    const result = await this.repo.moderateDevice({
      deviceId: input.deviceId,
      action: input.action,
      freezeChats,
      reason,
    });
    if (!result.found) {
      throw new NotFoundError("Device not found.");
    }
    if (result.cannotDeleteLinked) {
      throw new ValidationError(
        "Email-linked devices cannot be deleted here. Revoke the device or manage the linked user account instead.",
        { code: "DEVICE_LINKED_TO_USER" },
      );
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: `device_${input.action}`,
      targetType: "device",
      targetId: input.deviceId,
      reason,
      metadata: {
        freezeChats,
        frozenChatsCount: result.frozenChatsCount,
      },
    });

    return {
      ok: true,
      action: input.action,
      frozenChatsCount: result.frozenChatsCount,
    };
  }

  async cleanupDevices(
    admin: AdminConsoleActor,
    input: ConsoleDevicesCleanupInput,
  ): Promise<ConsoleDevicesCleanupOutput> {
    if (!this.repo.cleanupIdleAnonymousDevices) {
      throw new NotFoundError("Device cleanup is unavailable.");
    }
    const idleDays = Math.min(365, Math.max(1, Math.floor(input.idleDays ?? 30)));
    const dryRun = Boolean(input.dryRun);
    const deletedCount = await this.repo.cleanupIdleAnonymousDevices({ idleDays, dryRun });

    if (!dryRun) {
      await this.repo.insertAuditLog({
        adminUserId: admin.adminUserId,
        adminEmail: admin.email,
        action: "devices_cleanup",
        targetType: "device",
        targetId: "idle_anonymous",
        reason: `Cleaned anonymous devices idle >= ${idleDays} days`,
        metadata: {
          idleDays,
          deletedCount,
        },
      });
    }

    return {
      ok: true,
      dryRun,
      idleDays,
      deletedCount,
    };
  }

  async listOperators(): Promise<ConsoleOperatorsListOutput> {
    if (!this.repo.listOperators) {
      throw new NotFoundError("Operator listing is unavailable.");
    }
    const rows = await this.repo.listOperators();
    return {
      operators: rows.map((row) => ({
        ...row,
        isEnvRoot: this.adminEmailSet.has(row.email.trim().toLowerCase()),
      })),
    };
  }

  async updateOperator(
    admin: AdminConsoleActor,
    input: ConsoleOperatorUpdateInput,
  ): Promise<ConsoleOperatorUpdateOutput> {
    if (!this.repo.upsertOperator) {
      throw new NotFoundError("Operator management is unavailable.");
    }
    const check = normalizeAndValidateBusinessEmail(input.email);
    if (!check.ok) {
      throw new ValidationError(check.message, { code: check.code });
    }
    const canonical = check.canonicalEmail;
    const isEnvRoot = this.adminEmailSet.has(canonical);

    if (isEnvRoot && (input.banned === true || input.role === "moderator")) {
      throw new ForbiddenError(
        "Root super-admin operators are controlled by DROPNOTE_ADMIN_EMAILS and cannot be demoted or banned here.",
      );
    }
    if (!isEnvRoot && input.role === "super_admin") {
      throw new ForbiddenError(
        "Super-admin operators are managed via DROPNOTE_ADMIN_EMAILS.",
      );
    }

    const emailHmac = computeEmailHmac(canonical, this.emailHmacPepper);
    const saved = await this.repo.upsertOperator({
      email: canonical,
      emailHmac,
      role: input.role,
      banned: input.banned,
      reason: input.reason?.trim() || null,
    });

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "operator_updated",
      targetType: "console_operator",
      targetId: saved.id,
      reason: input.reason?.trim() || null,
      metadata: {
        operatorEmail: saved.email,
        role: saved.role,
        ...(input.banned !== undefined ? { banned: input.banned } : {}),
      },
    });

    return {
      ok: true,
      operator: {
        ...saved,
        isEnvRoot,
      },
    };
  }

  private async resolveCurrentEmailSettings() {
    const rows = this.emailSettingsRepo ? await this.emailSettingsRepo.listAll() : [];
    return resolveEffectiveEmailSettings({
      rows,
      envFallback: this.emailEnvFallback,
      decryptKeys: this.settingsEncryptionKeys,
      encryptionKeyConfigured: this.settingsEncryptionKeyConfigured,
    });
  }

  async getEmailSettings(): Promise<ConsoleEmailSettingsGetOutput> {
    const resolved = await this.resolveCurrentEmailSettings();
    return resolved.view;
  }

  async updateEmailSettings(
    admin: AdminConsoleActor,
    input: ConsoleEmailSettingsUpdateInput,
  ): Promise<ConsoleEmailSettingsUpdateOutput> {
    if (!this.emailSettingsRepo) {
      throw new NotFoundError("Email settings repository is unavailable.");
    }

    const entries: EmailSettingUpsertEntry[] = [];
    const auditMetadata: Record<string, unknown> = {};

    if (input.provider !== undefined) {
      entries.push({
        settingKey: "provider",
        valueText: input.provider,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.provider = input.provider || "auto";
    }

    if (input.smtpHost !== undefined) {
      const check = validateSmtpHost(input.smtpHost, this.isProduction);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_SMTP_HOST" });
      }
      entries.push({
        settingKey: "smtp_host",
        valueText: check.value,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.smtp_host = check.value;
    }

    if (input.smtpPort !== undefined) {
      const portText = input.smtpPort === null ? "" : String(input.smtpPort);
      entries.push({
        settingKey: "smtp_port",
        valueText: portText,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.smtp_port = input.smtpPort;
    }

    if (input.smtpSecure !== undefined) {
      const secureText =
        input.smtpSecure === null ? "" : input.smtpSecure ? "true" : "false";
      entries.push({
        settingKey: "smtp_secure",
        valueText: secureText,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.smtp_secure = input.smtpSecure;
    }

    if (input.smtpUser !== undefined) {
      if (/[\r\n\0]/.test(input.smtpUser)) {
        throw new ValidationError("SMTP username must not contain control characters.");
      }
      entries.push({
        settingKey: "smtp_user",
        valueText: input.smtpUser.trim(),
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.smtp_user = input.smtpUser.trim();
    }

    // Blank smtpPass preserves the existing secret (write-only semantics).
    if (typeof input.smtpPass === "string" && input.smtpPass.length > 0) {
      if (this.isProduction && !this.settingsEncryptionKeyConfigured) {
        throw new ValidationError(
          "SETTINGS_ENCRYPTION_KEY must be configured in production before storing SMTP secrets in the database.",
          { code: "ENCRYPTION_KEY_MISSING" },
        );
      }
      const primaryKey = this.settingsEncryptionKeys[0];
      if (!primaryKey) {
        throw new ValidationError("No settings encryption key is available.", {
          code: "ENCRYPTION_KEY_MISSING",
        });
      }
      entries.push({
        settingKey: "smtp_pass",
        valueText: null,
        encryptedValue: encryptSettingSecret(input.smtpPass, "smtp_pass", primaryKey),
        isSecret: true,
        keyVersion: 1,
      });
      // Security invariant: never log plaintext secrets in audit logs
      auditMetadata.smtp_pass = "[REDACTED]";
    }

    if (input.emailFrom !== undefined) {
      const check = validateEmailFromField(input.emailFrom);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_EMAIL_FROM" });
      }
      entries.push({
        settingKey: "email_from",
        valueText: check.value,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.email_from = check.value;
    }

    if (input.emailReplyTo !== undefined) {
      const check = validateEmailAddressField(input.emailReplyTo, "Reply-To address");
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_EMAIL_REPLY_TO" });
      }
      entries.push({
        settingKey: "email_reply_to",
        valueText: check.value,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.email_reply_to = check.value;
    }

    if (input.emailAuditBcc !== undefined) {
      const check = validateEmailAddressField(input.emailAuditBcc, "Audit BCC address");
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_EMAIL_AUDIT_BCC" });
      }
      entries.push({
        settingKey: "email_audit_bcc",
        valueText: check.value,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.email_audit_bcc = check.value;
    }

    if (input.safetyAppealEmail !== undefined) {
      const check = validateEmailAddressField(
        input.safetyAppealEmail,
        "Safety appeal email",
      );
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_SAFETY_APPEAL_EMAIL" });
      }
      entries.push({
        settingKey: "safety_appeal_email",
        valueText: check.value,
        encryptedValue: null,
        isSecret: false,
        keyVersion: 1,
      });
      auditMetadata.safety_appeal_email = check.value;
    }

    if (entries.length > 0) {
      await this.emailSettingsRepo.upsertMany(entries, admin.email);
      await this.repo.insertAuditLog({
        adminUserId: admin.adminUserId,
        adminEmail: admin.email,
        action: "email_settings_updated",
        targetType: "email_settings",
        targetId: "email",
        reason: `Updated ${entries.map((e) => e.settingKey).join(", ")}`,
        metadata: auditMetadata,
      });
    }

    const updated = await this.resolveCurrentEmailSettings();
    return { ok: true, settings: updated.view };
  }

  async resetEmailSettings(
    admin: AdminConsoleActor,
    input: ConsoleEmailSettingsResetInput,
  ): Promise<ConsoleEmailSettingsUpdateOutput> {
    if (!this.emailSettingsRepo) {
      throw new NotFoundError("Email settings repository is unavailable.");
    }
    const keys: ConsoleEmailSettingKey[] | undefined = input.keys;
    await this.emailSettingsRepo.deleteKeys(keys);
    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_settings_reset",
      targetType: "email_settings",
      targetId: "email",
      reason: keys ? `Reset ${keys.join(", ")}` : "Reset all email settings to env defaults",
      metadata: { keys: keys ?? "all" },
    });
    const updated = await this.resolveCurrentEmailSettings();
    return { ok: true, settings: updated.view };
  }

  async testEmailSettings(
    admin: AdminConsoleActor,
    input: ConsoleEmailSettingsTestInput,
  ): Promise<ConsoleEmailSettingsTestOutput> {
    const current = await this.resolveCurrentEmailSettings();
    const merged = { ...current.config };

    if (input.provider !== undefined) merged.provider = input.provider;
    if (input.smtpHost !== undefined) {
      const check = validateSmtpHost(input.smtpHost, this.isProduction);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_SMTP_HOST" });
      }
      merged.smtpHost = check.value;
    }
    if (input.smtpPort !== undefined) {
      merged.smtpPort = input.smtpPort ?? undefined;
    }
    if (input.smtpSecure !== undefined) {
      merged.smtpSecure = input.smtpSecure ?? undefined;
    }
    if (input.smtpUser !== undefined) merged.smtpUser = input.smtpUser.trim();
    if (typeof input.smtpPass === "string" && input.smtpPass.length > 0) {
      merged.smtpPass = input.smtpPass;
    }
    if (input.emailFrom !== undefined) {
      const check = validateEmailFromField(input.emailFrom);
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_EMAIL_FROM" });
      }
      merged.emailFrom = check.value;
    }
    if (input.emailReplyTo !== undefined) {
      const check = validateEmailAddressField(input.emailReplyTo, "Reply-To address");
      if (!check.ok) {
        throw new ValidationError(check.message, { code: "INVALID_EMAIL_REPLY_TO" });
      }
      merged.emailReplyTo = check.value;
    }

    const sendTestEmail = Boolean(input.sendTestEmail);
    const candidateAdapter = createEmailSenderFromConfig(merged);
    const isSmtp = candidateAdapter instanceof NodemailerEmailAdapter;
    const provider: "smtp" | "console" = isSmtp ? "smtp" : "console";

    let ok = false;
    let verified = false;
    let messageId: string | null = null;
    let detail = "";

    try {
      if (isSmtp) {
        await candidateAdapter.verifyConnection();
        verified = true;
        if (sendTestEmail) {
          const rendered = renderAdminNoticeEmail({
            subject: "DropNote SMTP Test Email",
            heading: "SMTP configuration verified",
            message: `This test email was sent to ${admin.email} from DropNote Admin Console to verify outbound SMTP delivery.`,
            eyebrow: "DropNote Console",
            appUrl: this.appUrl,
          });
          const res = await candidateAdapter.send({
            to: admin.email,
            subject: rendered.subject,
            text: rendered.text,
            html: rendered.html,
            category: "admin_manual",
            skipAuditBcc: true,
          });
          messageId = res.messageId ?? null;
          detail = `SMTP handshake verified and test email sent to ${admin.email}.`;
        } else {
          detail = "SMTP handshake and credentials verified successfully.";
        }
      } else {
        verified = true;
        if (sendTestEmail) {
          const res = await candidateAdapter.send({
            to: admin.email,
            subject: "DropNote Console Email Mode Test",
            text: "Email delivery is currently set to console mode.",
            html: "<p>Email delivery is currently set to console mode.</p>",
            category: "admin_manual",
            skipAuditBcc: true,
          });
          messageId = (res && typeof res === "object" && res.messageId) || null;
          detail = "Console email mode active — message logged to server terminal.";
        } else {
          detail = "Console email mode active (no SMTP host configured).";
        }
      }
      ok = true;
    } catch (err) {
      ok = false;
      detail = sanitizeJobErrorMessage(err);
    }

    await this.repo.insertAuditLog({
      adminUserId: admin.adminUserId,
      adminEmail: admin.email,
      action: "email_settings_tested",
      targetType: "email_settings",
      targetId: "email",
      reason: ok ? (sendTestEmail ? "Test email sent" : "SMTP verified") : "SMTP test failed",
      metadata: {
        provider,
        sendTestEmail,
        ok,
        verified,
        messageId,
      },
    });

    return { ok, provider, verified, messageId, detail };
  }
}
