import {
  LINK_NOT_ALLOWED_CODE,
  normalizeAndValidateBusinessEmail,
  validateTextNoLinks,
  type AirNoteDto,
  type ConsoleAirNotesListOutput,
  type ConsoleAirNotesModerateInput,
  type ConsoleAuditLogsListInput,
  type ConsoleAuditLogsOutput,
  type ConsoleEmailTemplateItemDto,
  type ConsoleEmailTemplatePreviewInput,
  type ConsoleEmailTemplatePreviewOutput,
  type ConsoleEmailTemplateResetInput,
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
  type ConsoleSafetyReportsOutput,
  type ConsoleSendEmailInput,
  type ConsoleSendEmailOutput,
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
import {
  EMAIL_TEMPLATE_SPECS,
  MANAGED_EMAIL_TEMPLATE_KEYS,
  renderAdminNoticeEmail,
  renderEnforcementNoticeEmail,
  renderManagedEmailTemplate,
  resolveManagedEmailTemplate,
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
import type {
  AdminConsoleActor,
  AdminConsoleRepository,
} from "../ports/AdminConsoleRepository";
import type { EmailTemplatesRepository } from "../ports/EmailTemplatesRepository";

export interface AdminConsoleServiceDeps {
  repo: AdminConsoleRepository;
  spaceFeedRepo?: SpaceFeedRepository;
  airNotesRepo?: AirNotesRepository;
  emailSender?: EmailSenderPort;
  emailTemplatesRepo?: EmailTemplatesRepository;
  appUrl?: string;
  adminEmails?: readonly string[];
  emailHmacPepper?: string;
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
  private readonly appUrl: string;
  private readonly adminEmailSet: Set<string>;
  private readonly emailHmacPepper: string;
  private readonly now: () => number;

  constructor(deps: AdminConsoleServiceDeps) {
    this.repo = deps.repo;
    this.spaceFeedRepo = deps.spaceFeedRepo;
    this.airNotesRepo = deps.airNotesRepo;
    this.emailSender = deps.emailSender;
    this.emailTemplatesRepo = deps.emailTemplatesRepo;
    this.appUrl = deps.appUrl ?? "https://dropnote.ch";
    this.adminEmailSet = buildNormalizedAdminEmailSet([...(deps.adminEmails ?? [])]);
    this.emailHmacPepper = deps.emailHmacPepper?.trim() || "dropnote-dev-only-email-hmac-pepper";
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

    if (suspend && this.emailSender && this.repo.findConsumerUserEmailById) {
      try {
        const user = await this.repo.findConsumerUserEmailById(input.userId);
        if (user?.email) {
          const reason = input.reason?.trim() || "Account suspended by DropNote moderation.";
          const rendered = await resolveManagedEmailTemplate({
            key: "enforcement_notice",
            variables: { reason, appealEmail: "safety@dropnote.ch", appUrl: this.appUrl },
            templateStore: this.emailTemplatesRepo,
            fallback: () =>
              renderEnforcementNoticeEmail({
                reason,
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

  async sendEmail(
    admin: AdminConsoleActor,
    input: ConsoleSendEmailInput,
  ): Promise<ConsoleSendEmailOutput> {
    if (!this.emailSender) {
      throw new ValidationError("Email sender is not configured.");
    }

    let recipientEmail: string;
    let defaultHeading = "Message from DropNote";
    let defaultSubject = "Message from DropNote";
    let eyebrow = "DropNote Team";

    if (input.targetType === "user") {
      const user = await this.repo.findConsumerUserEmailById?.(input.targetId);
      if (!user?.email) {
        throw new NotFoundError("Consumer user email not found.");
      }
      recipientEmail = user.email;
    } else {
      const org = await this.repo.findHostOrgOwnerEmailById?.(input.targetId);
      if (!org?.email) {
        throw new NotFoundError("Host organization owner email not found.");
      }
      recipientEmail = org.email;
      defaultHeading = `Regarding ${org.businessName}`;
      defaultSubject = `DropNote Host Portal · ${org.businessName}`;
      eyebrow = "DropNote Host Portal";
    }

    const rendered =
      input.templateKey === "enforcement_notice"
        ? await resolveManagedEmailTemplate({
            key: "enforcement_notice",
            variables: {
              reason: input.message,
              appealEmail: "safety@dropnote.ch",
              appUrl: this.appUrl,
            },
            templateStore: this.emailTemplatesRepo,
            fallback: () =>
              renderEnforcementNoticeEmail({
                reason: input.message,
                appUrl: this.appUrl,
              }),
          })
        : renderAdminNoticeEmail({
            subject:
              input.subject?.trim() ||
              (input.templateKey === "host_followup"
                ? defaultSubject
                : "Notice from DropNote"),
            heading: input.heading?.trim() || defaultHeading,
            message: input.message,
            eyebrow,
            appUrl: this.appUrl,
          });

    const sendRes = await this.emailSender.send({
      to: recipientEmail,
      subject: rendered.subject,
      html: rendered.html,
      text: rendered.text,
      category: "admin_manual",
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

  private buildEmailTemplateItem(
    key: ManagedEmailTemplateKey,
    override: EmailTemplateOverrideRecord | null,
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
    const preview = renderManagedEmailTemplate(key, fields, {
      ...spec.sampleVariables,
      appUrl: this.appUrl,
    });
    return {
      key,
      label: spec.label,
      description: spec.description,
      isCustomized: Boolean(override),
      requiredTokens: [...spec.requiredTokens],
      allowedTokens: [...spec.allowedTokens],
      forbiddenTokens: [...spec.forbiddenTokens],
      subject: fields.subject,
      eyebrow: fields.eyebrow,
      heading: fields.heading,
      bodyText: fields.bodyText,
      footerNote: fields.footerNote,
      updatedByEmail: override?.updatedByEmail ?? null,
      updatedAt: override?.updatedAt ?? null,
      previewSubject: preview.subject,
      previewHtml: preview.html,
    };
  }

  async listEmailTemplates(): Promise<ConsoleEmailTemplatesListOutput> {
    const overrides = this.emailTemplatesRepo
      ? await this.emailTemplatesRepo.listOverrides()
      : [];
    const byKey = new Map(overrides.map((o) => [o.templateKey, o]));
    return {
      templates: MANAGED_EMAIL_TEMPLATE_KEYS.map((key) =>
        this.buildEmailTemplateItem(key, byKey.get(key) ?? null),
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
    const saved = await this.emailTemplatesRepo.upsertOverride(input.key, fields, admin.email);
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
      template: this.buildEmailTemplateItem(input.key, saved),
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
      template: this.buildEmailTemplateItem(input.key, null),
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
    const spec = EMAIL_TEMPLATE_SPECS[input.key];
    const preview = renderManagedEmailTemplate(input.key, fields, {
      ...spec.sampleVariables,
      appUrl: this.appUrl,
    });
    return {
      ok: true,
      subject: preview.subject,
      html: preview.html,
      text: preview.text,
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
}
