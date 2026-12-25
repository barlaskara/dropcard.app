import { randomBytes } from "node:crypto";
import { LINK_NOT_ALLOWED_CODE } from "@dropnote/contracts";
import { describe, expect, it } from "vitest";
import { ConsoleEmailAdapter } from "../../../kernel/email";
import { InMemoryAirNotesRepository } from "../../airnotes";
import { InMemorySpaceFeedRepository } from "../../space-feed";
import { AdminConsoleService } from "../application/AdminConsoleService";
import { InMemoryAdminConsoleRepository } from "../infra/InMemoryAdminConsoleRepository";
import { InMemoryEmailSettingsRepository } from "../infra/InMemoryEmailSettingsRepository";
import { InMemoryEmailTemplatesRepository } from "../infra/InMemoryEmailTemplatesRepository";

const ADMIN = { adminUserId: "99999999-9999-4999-8999-999999999999", email: "admin@dropnote.ch" };

describe("AdminConsoleService", () => {
  it("verifies and suspends host orgs, pauses org spaces on suspend, and writes immutable audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({ repo });

    const orgId = "11111111-1111-4111-8111-111111111111";
    repo.seedHostOrg({
      id: orgId,
      owner_host_user_id: "22222222-2222-4222-8222-222222222222",
      business_name: "Lindenhof Kiosk",
      business_type: "cafe",
      address_line: "Lindenhof 1",
      city: "Zurich",
      country: "CH",
      website_url: null,
      contact_phone: null,
      tax_or_reg_id: "CHE-111.222.333",
      plan_tier: "pro",
      subscription_status: "active",
      verification_status: "unverified",
      verified_at: null,
      verified_by_email: null,
      verification_note: null,
      pos_provider: null,
      erp_external_ref: null,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    });

    const verified = await service.reviewHost(ADMIN, {
      orgId,
      action: "verify",
      note: "UID matched commercial registry",
    });
    expect(verified.organization.verificationStatus).toBe("verified");
    expect(repo.pausedOrgIds.has(orgId)).toBe(false);

    const suspended = await service.reviewHost(ADMIN, {
      orgId,
      action: "suspend",
      note: "Abuse report confirmed",
    });
    expect(suspended.organization.verificationStatus).toBe("suspended");
    expect(repo.pausedOrgIds.has(orgId)).toBe(true);

    const logs = await service.listAuditLogs();
    expect(logs.logs.map((l) => l.action)).toEqual(["host_suspend", "host_verify"]);
  });

  it("moderates public AirNotes, Open Space posts, and consumer user bans with audit trail", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const airNotesRepo = new InMemoryAirNotesRepository();
    const spaceFeedRepo = new InMemorySpaceFeedRepository();
    const service = new AdminConsoleService({ repo, airNotesRepo, spaceFeedRepo });

    const note = await airNotesRepo.createNote({
      authorUserId: "33333333-3333-4333-8333-333333333333",
      authorDeviceId: null,
      visibility: "public",
      body: "Offending public AirNote",
      placeLabel: null,
      lat: 47.37,
      lng: 8.54,
      radiusM: 100,
      expiresAtIso: new Date(Date.now() + 86_400_000).toISOString(),
    });

    await service.moderateAirNote(ADMIN, {
      action: "hide_note",
      targetId: note.id,
      reason: "Spam",
    });
    const afterHide = await airNotesRepo.findNoteById(note.id, null);
    expect(afterHide?.status).toBe("hidden");

    const offenderId = "44444444-4444-4444-8444-444444444444";
    await service.setUserBan(ADMIN, {
      userId: offenderId,
      action: "suspend",
      reason: "Harassment",
    });
    expect(repo.bannedUsers.has(offenderId)).toBe(true);

    await service.setUserBan(ADMIN, {
      userId: offenderId,
      action: "unban",
    });
    expect(repo.bannedUsers.has(offenderId)).toBe(false);

    const logs = await service.listAuditLogs();
    expect(logs.logs).toHaveLength(3);
  });

  it("lists and edits venue spaces with unified coords validation, zero-link checks, and audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({ repo });
    const spaceId = "55555555-5555-4555-8555-555555555555";

    repo.seedSpace({
      id: "linden-cafe",
      dbId: spaceId,
      name: "Linden Café",
      category: "cafe",
      blurb: "Neighborhood coffee house.",
      hostedByMe: false,
      active: true,
      createdAt: Date.now(),
      liveVisitors: 2,
      lat: 47.3729,
      lng: 8.5407,
      radiusM: 250,
      discoverableOnMap: true,
      requirePreapproval: false,
      feedPaused: false,
      checkinTtlMinutes: 180,
      endsAt: null,
      hostOrgId: "11111111-1111-4111-8111-111111111111",
      hostBusinessName: "Linden GmbH",
      hostOwnerEmail: "owner@linden.ch",
      hostVerificationStatus: "verified",
    });

    const listed = await service.listSpaces({ search: "linden" });
    expect(listed.spaces).toHaveLength(1);
    expect(listed.spaces[0]!.id).toBe("linden-cafe");

    await expect(
      service.updateSpace(ADMIN, {
        spaceId,
        description: "Click https://phishing.example",
      }),
    ).rejects.toMatchObject({ details: { code: LINK_NOT_ALLOWED_CODE } });

    await expect(
      service.updateSpace(ADMIN, {
        spaceId,
        lat: 47.38,
      }),
    ).rejects.toThrow(/latitude and longitude/i);

    const updated = await service.updateSpace(ADMIN, {
      spaceId,
      name: "Linden Roastery",
      category: "bar",
      description: "Updated verified garden entrance.",
      lat: 47.3735,
      lng: 8.5412,
      radiusM: 350,
      discoverableOnMap: true,
      reason: "Corrected venue pin",
    });

    expect(updated.space.name).toBe("Linden Roastery");
    expect(updated.space.lat).toBe(47.3735);
    expect(updated.space.radiusM).toBe(350);

    const logs = await service.listAuditLogs();
    expect(logs.logs[0]?.action).toBe("space_update");
    expect(logs.logs[0]?.targetType).toBe("space");
    expect(logs.logs[0]?.targetId).toBe(spaceId);
    expect(logs.logs[0]?.reason).toBe("Corrected venue pin");
  });

  it("sends on-demand email to users/hosts and sends enforcement email on manual suspend without storing email body in audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailSender = new ConsoleEmailAdapter();
    const service = new AdminConsoleService({
      repo,
      emailSender,
      appUrl: "https://dropnote.ch",
    });

    const userId = "66666666-6666-4666-8666-666666666666";
    repo.consumerEmails.set(userId, "alice@gmail.com");

    const orgId = "77777777-7777-4777-8777-777777777777";
    repo.seedHostOrg(
      {
        id: orgId,
        owner_host_user_id: "88888888-8888-4888-8888-888888888888",
        business_name: "Cafe Aurora",
        business_type: "cafe",
        address_line: null,
        city: "Bern",
        country: "CH",
        website_url: null,
        contact_phone: null,
        tax_or_reg_id: null,
        plan_tier: "starter",
        subscription_status: "trialing",
        verification_status: "unverified",
        verified_at: null,
        verified_by_email: null,
        verification_note: null,
        pos_provider: null,
        erp_external_ref: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "owner@aurora.ch",
      1,
    );

    const sendRes = await service.sendEmail(ADMIN, {
      targetType: "host_org",
      targetId: orgId,
      templateKey: "host_followup",
      subject: "Quick verification question",
      message: "Could you confirm your street number?",
      reason: "Verification follow-up",
    });
    expect(sendRes.ok).toBe(true);
    expect(sendRes.messageId).toBeTruthy();
    expect(emailSender.sentMessages[0]?.to).toBe("owner@aurora.ch");
    expect(emailSender.sentMessages[0]?.category).toBe("admin_manual");

    await service.setUserBan(ADMIN, {
      userId,
      action: "suspend",
      reason: "Repeated harassment reports",
    });
    expect(emailSender.sentMessages[1]?.to).toBe("alice@gmail.com");
    expect(emailSender.sentMessages[1]?.category).toBe("enforcement");

    const logs = await service.listAuditLogs();
    expect(logs.logs.map((l) => l.action)).toEqual(["user_suspend", "email_sent"]);
    expect(JSON.stringify(logs.logs)).not.toContain("confirm your street number");
  });

  it("lists, validates, previews, saves, and resets structured email templates with audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailTemplatesRepo = new InMemoryEmailTemplatesRepository();
    const service = new AdminConsoleService({
      repo,
      emailTemplatesRepo,
      appUrl: "https://dropnote.ch",
    });

    const initial = await service.listEmailTemplates();
    expect(initial.templates).toHaveLength(6);
    expect(initial.templates.every((t) => !t.isCustomized)).toBe(true);

    await expect(
      service.updateEmailTemplate(ADMIN, {
        key: "unread_reminder",
        subject: "Reminder {{summaryPhrase}}",
        eyebrow: "DropNote",
        heading: "Unread",
        bodyText: "Peek: {{messageBody}} — {{unsubscribeUrl}}",
        footerNote: null,
      }),
    ).rejects.toThrow(/peer-blind/i);

    const preview = await service.previewEmailTemplate({
      key: "otp_login",
      subject: "Your code: {{code}}",
      eyebrow: "Verify",
      heading: "Sign in to DropNote",
      bodyText: "Use {{code}} within {{expiresMinutes}} minutes.",
      footerNote: "Keep it secret.",
    });
    expect(preview.ok).toBe(true);
    expect(preview.subject).toBe("Your code: 482910");
    expect(preview.html).toContain("482910");

    const saved = await service.updateEmailTemplate(ADMIN, {
      key: "otp_login",
      subject: "Your code: {{code}}",
      eyebrow: "Verify",
      heading: "Sign in to DropNote",
      bodyText: "Use {{code}} within {{expiresMinutes}} minutes.",
      footerNote: "Keep it secret.",
    });
    expect(saved.template.isCustomized).toBe(true);
    expect(saved.template.updatedByEmail).toBe(ADMIN.email);

    const reset = await service.resetEmailTemplate(ADMIN, { key: "otp_login" });
    expect(reset.template.isCustomized).toBe(false);

    const logs = await service.listAuditLogs();
    expect(logs.logs.map((l) => l.action)).toEqual([
      "email_template_reset",
      "email_template_updated",
    ]);
  });

  it("lists consumer users by email/UUID/status without exposing private messages", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({ repo });

    const activeId = "10101010-1010-4010-8010-101010101010";
    const bannedId = "20202020-2020-4020-8020-202020202020";
    repo.seedConsumerUser({
      id: activeId,
      email: "active@gmail.com",
      emailVerified: true,
      role: "user",
      strikeCount: 0,
      bannedAt: null,
      banReason: null,
      passkeyCount: 1,
      emailRemindersEnabled: true,
      lastActiveAt: Date.now(),
      createdAt: Date.now() - 10_000,
    });
    repo.seedConsumerUser({
      id: bannedId,
      email: "banned@proton.me",
      emailVerified: true,
      role: "user",
      strikeCount: 3,
      bannedAt: Date.now(),
      banReason: "Abuse",
      passkeyCount: 0,
      emailRemindersEnabled: false,
      lastActiveAt: null,
      createdAt: Date.now(),
    });

    const all = await service.listConsumerUsers({});
    expect(all.users).toHaveLength(2);

    const onlySuspended = await service.listConsumerUsers({ status: "suspended" });
    expect(onlySuspended.users.map((u) => u.id)).toEqual([bannedId]);

    const byUuid = await service.listConsumerUsers({ search: activeId });
    expect(byUuid.users.map((u) => u.email)).toEqual(["active@gmail.com"]);

    const byEmail = await service.listConsumerUsers({ search: "proton" });
    expect(byEmail.users.map((u) => u.id)).toEqual([bannedId]);
  });

  it("manages console moderators while protecting env-root super_admin accounts and auditing metadata", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({
      repo,
      adminEmails: ["root@dropnote.ch"],
      emailHmacPepper: "test-pepper-value",
    });

    await repo.upsertOperator({
      email: "root@dropnote.ch",
      emailHmac: "hmac-root",
      role: "super_admin",
    });

    await expect(
      service.updateOperator(ADMIN, {
        email: "root@dropnote.ch",
        role: "moderator",
      }),
    ).rejects.toThrow(/DROPNOTE_ADMIN_EMAILS/);

    await expect(
      service.updateOperator(ADMIN, {
        email: "root@dropnote.ch",
        role: "super_admin",
        banned: true,
      }),
    ).rejects.toThrow(/DROPNOTE_ADMIN_EMAILS/);

    await expect(
      service.updateOperator(ADMIN, {
        email: "mod@dropnote.ch",
        role: "super_admin",
      }),
    ).rejects.toThrow(/DROPNOTE_ADMIN_EMAILS/);

    const created = await service.updateOperator(ADMIN, {
      email: "mod@dropnote.ch",
      role: "moderator",
      reason: "Onboarded moderator",
    });
    expect(created.operator.role).toBe("moderator");
    expect(created.operator.isEnvRoot).toBe(false);

    const ops = await service.listOperators();
    expect(ops.operators.find((o) => o.email === "root@dropnote.ch")?.isEnvRoot).toBe(true);
    expect(ops.operators.find((o) => o.email === "mod@dropnote.ch")?.isEnvRoot).toBe(false);

    const filteredLogs = await service.listAuditLogs({ action: "operator_updated" });
    expect(filteredLogs.logs).toHaveLength(1);
    expect(filteredLogs.logs[0]?.metadata).toMatchObject({
      operatorEmail: "mod@dropnote.ch",
      role: "moderator",
    });
  });

  it("encrypts SMTP secrets at rest, never leaks them in responses or audit logs, blocks SSRF, and resets to env", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailSettingsRepo = new InMemoryEmailSettingsRepository();
    const emailSender = new ConsoleEmailAdapter();
    const encKey = randomBytes(32);

    const service = new AdminConsoleService({
      repo,
      emailSettingsRepo,
      emailSender,
      emailEnvFallback: {
        provider: "console",
        smtpHost: "env.smtp.example.com",
        smtpPort: 587,
        safetyAppealEmail: "env-safety@dropnote.ch",
      },
      settingsEncryptionKeys: [encKey],
      settingsEncryptionKeyConfigured: true,
      isProduction: true,
      getSafetyAppealEmail: async () => {
        const current = await emailSettingsRepo.listAll();
        const found = current.find((r) => r.settingKey === "safety_appeal_email");
        return found?.valueText || "env-safety@dropnote.ch";
      },
    });

    // SSRF protections in production
    await expect(
      service.updateEmailSettings(ADMIN, { smtpHost: "127.0.0.1" }),
    ).rejects.toThrow(/private networks|localhost/i);
    await expect(
      service.updateEmailSettings(ADMIN, { smtpHost: "169.254.169.254" }),
    ).rejects.toThrow(/private networks|localhost/i);
    await expect(
      service.updateEmailSettings(ADMIN, { smtpHost: "localhost" }),
    ).rejects.toThrow(/private networks|localhost/i);

    const updated = await service.updateEmailSettings(ADMIN, {
      provider: "smtp",
      smtpHost: "smtp-relay.brevo.com",
      smtpPort: 587,
      smtpUser: "relay-user",
      smtpPass: "top-secret-smtp-password",
      emailFrom: "DropNote <info@dropnote.ch>",
      safetyAppealEmail: "appeals@dropnote.ch",
    });

    expect(updated.settings.effectiveProvider).toBe("smtp");
    const passItem = updated.settings.items.find((i) => i.key === "smtp_pass");
    expect(passItem?.isSecret).toBe(true);
    expect(passItem?.hasValue).toBe(true);
    expect(passItem?.value).toBeNull();
    expect(passItem?.maskedPreview).toBe("••••••••");
    expect(JSON.stringify(updated)).not.toContain("top-secret-smtp-password");

    // Stored encrypted in repo
    const storedPass = emailSettingsRepo.records.get("smtp_pass");
    expect(storedPass?.valueText).toBeNull();
    expect(storedPass?.encryptedValue?.startsWith("v1:")).toBe(true);
    expect(storedPass?.encryptedValue).not.toContain("top-secret-smtp-password");

    // Audit log redacts secret
    const logs = await service.listAuditLogs({ action: "email_settings_updated" });
    expect(logs.logs).toHaveLength(1);
    expect(logs.logs[0]?.metadata?.smtp_pass).toBe("[REDACTED]");
    expect(JSON.stringify(logs.logs)).not.toContain("top-secret-smtp-password");

    // Safety appeal email override propagates to enforcement notice
    const userId = "66666666-6666-4666-8666-666666666666";
    repo.consumerEmails.set(userId, "alice@gmail.com");
    await service.setUserBan(ADMIN, { userId, action: "suspend", reason: "Policy violation" });
    expect(emailSender.sentMessages[0]?.text).toContain("appeals@dropnote.ch");

    // Reset restores env fallback
    const resetRes = await service.resetEmailSettings(ADMIN, {});
    expect(resetRes.settings.items.find((i) => i.key === "smtp_host")?.value).toBe(
      "env.smtp.example.com",
    );
    expect(resetRes.settings.items.find((i) => i.key === "smtp_host")?.source).toBe("env");
  });

  it("fails closed in production when saving smtpPass without SETTINGS_ENCRYPTION_KEY", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailSettingsRepo = new InMemoryEmailSettingsRepository();
    const service = new AdminConsoleService({
      repo,
      emailSettingsRepo,
      settingsEncryptionKeys: [],
      settingsEncryptionKeyConfigured: false,
      isProduction: true,
    });

    await expect(
      service.updateEmailSettings(ADMIN, { smtpPass: "my-secret" }),
    ).rejects.toThrow(/SETTINGS_ENCRYPTION_KEY/);
  });

  it("exposes defaults/previewText, uses live safety_appeal_email, and sends test-send strictly to admin email", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailTemplatesRepo = new InMemoryEmailTemplatesRepository();
    const emailSender = new ConsoleEmailAdapter();
    const service = new AdminConsoleService({
      repo,
      emailTemplatesRepo,
      emailSender,
      appUrl: "https://dropnote.ch",
      getSafetyAppealEmail: async () => "live-appeals@dropnote.ch",
    });

    const list = await service.listEmailTemplates();
    for (const tpl of list.templates) {
      expect(tpl.defaults.subject.length).toBeGreaterThan(0);
      expect(tpl.defaults.bodyText.length).toBeGreaterThan(0);
      expect(tpl.previewText.length).toBeGreaterThan(0);
    }
    const enf = list.templates.find((t) => t.key === "enforcement_notice");
    expect(enf?.previewHtml).toContain("live-appeals@dropnote.ch");
    expect(enf?.previewText).toContain("live-appeals@dropnote.ch");

    await expect(
      service.testSendEmailTemplate(ADMIN, {
        key: "unread_reminder",
        subject: "Reminder {{summaryPhrase}}",
        eyebrow: "DropNote",
        heading: "Unread",
        bodyText: "Peek {{messageBody}} {{unsubscribeUrl}}",
        footerNote: null,
      }),
    ).rejects.toThrow(/peer-blind/i);

    const testRes = await service.testSendEmailTemplate(ADMIN, {
      key: "enforcement_notice",
      subject: "Important notice",
      eyebrow: "Safety",
      heading: "Statement",
      bodyText: "Reason:\n\n{{reason}}\n\nAppeal: {{appealEmail}}",
      footerNote: null,
    });
    expect(testRes.ok).toBe(true);
    expect(testRes.sentTo).toBe(ADMIN.email);
    expect(emailSender.sentMessages).toHaveLength(1);
    expect(emailSender.sentMessages[0]?.to).toBe(ADMIN.email);
    expect(emailSender.sentMessages[0]?.subject).toBe("[TEST] Important notice");
    expect(emailSender.sentMessages[0]?.skipAuditBcc).toBe(true);
    expect(emailSender.sentMessages[0]?.html).toContain("live-appeals@dropnote.ch");

    const logs = await service.listAuditLogs({ action: "email_template_test_sent" });
    expect(logs.logs).toHaveLength(1);
    expect(logs.logs[0]?.targetId).toBe("enforcement_notice");
    expect(JSON.stringify(logs.logs)).not.toContain("Important notice");
  });

  it("prepares live recipient drafts, previews edited copy, enforces target/OTP rules, and sends unread_reminder with unsubscribe headers", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const emailTemplatesRepo = new InMemoryEmailTemplatesRepository();
    const emailSender = new ConsoleEmailAdapter();
    const service = new AdminConsoleService({
      repo,
      emailTemplatesRepo,
      emailSender,
      appUrl: "https://dropnote.ch",
      unsubscribeSecret: "test-unsub-secret-123",
    });

    // tokenMeta present on every template
    const tplList = await service.listEmailTemplates();
    const unreadTpl = tplList.templates.find((t) => t.key === "unread_reminder");
    expect(unreadTpl?.tokenMeta.some((m) => m.token === "unsubscribeUrl" && m.required)).toBe(true);
    expect(unreadTpl?.tokenMeta.every((m) => m.label.length > 0 && m.description.length > 0)).toBe(true);

    const userId = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
    repo.seedConsumerUser({
      id: userId,
      email: "reader@gmail.com",
      emailVerified: true,
      role: "user",
      strikeCount: 1,
      bannedAt: null,
      banReason: null,
      passkeyCount: 2,
      emailRemindersEnabled: false,
      lastActiveAt: Date.now() - 86_400_000,
      createdAt: Date.now() - 100_000,
    });
    repo.consumerUnreadCounts.set(userId, {
      unreadChatCount: 3,
      pendingRequestCount: 1,
      latestPasskeyName: "YubiKey 5C",
    });

    const orgId = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
    repo.seedHostOrg(
      {
        id: orgId,
        owner_host_user_id: "cccccccc-cccc-4ccc-8ccc-cccccccccccc",
        business_name: "Linden Bar",
        business_type: "bar",
        address_line: null,
        city: "Zurich",
        country: "CH",
        website_url: null,
        contact_phone: null,
        tax_or_reg_id: null,
        plan_tier: "pro",
        subscription_status: "active",
        verification_status: "verified",
        verified_at: new Date().toISOString(),
        verified_by_email: ADMIN.email,
        verification_note: null,
        pos_provider: null,
        erp_external_ref: null,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      },
      "hello@lindenbar.ch",
      4,
    );

    // Rejects manual OTP and incompatible template/target pairs
    await expect(
      service.prepareEmailDraft({
        targetType: "user",
        targetId: userId,
        templateKey: "otp_login" as never,
      }),
    ).rejects.toThrow(/OTP/i);
    await expect(
      service.prepareEmailDraft({
        targetType: "user",
        targetId: userId,
        templateKey: "host_followup",
      }),
    ).rejects.toThrow(/host organization/i);
    await expect(
      service.prepareEmailDraft({
        targetType: "host_org",
        targetId: orgId,
        templateKey: "unread_reminder",
      }),
    ).rejects.toThrow(/consumer user/i);

    // Consumer unread_reminder resolves live peer-blind counts & warns when reminders off
    const preparedUser = await service.prepareEmailDraft({
      targetType: "user",
      targetId: userId,
      templateKey: "unread_reminder",
    });
    expect(preparedUser.ok).toBe(true);
    expect(preparedUser.recipient.email).toBe("reader@gmail.com");
    expect(preparedUser.resolvedVariables.unreadChatCount).toBe("3");
    expect(preparedUser.resolvedVariables.pendingRequestCount).toBe("1");
    expect(preparedUser.resolvedVariables.summaryPhrase).toBe("3 unread chats and 1 pending request");
    expect(preparedUser.resolvedVariables.unsubscribeUrl).toContain("/api/email/unsubscribe?token=");
    expect(preparedUser.draft.subject).toContain("3 unread chats and 1 pending request");
    expect(preparedUser.warnings.some((w) => /turned off/i.test(w))).toBe(true);
    expect(preparedUser.preview.html).toContain("Open DropNote Inbox");

    // Host followup resolves live org metadata
    const preparedHost = await service.prepareEmailDraft({
      targetType: "host_org",
      targetId: orgId,
      templateKey: "host_followup",
    });
    expect(preparedHost.recipient.displayLabel).toBe("Linden Bar");
    expect(preparedHost.draft.subject).toContain("Linden Bar");
    expect(preparedHost.draft.bodyText).toContain("4 spaces");
    expect(preparedHost.draft.bodyText).toContain("Zurich, CH");

    // Preview composed edited copy for unread_reminder
    const preview = await service.previewComposedEmail({
      targetType: "user",
      targetId: userId,
      templateKey: "unread_reminder",
      subject: "Quick nudge from DropNote",
      eyebrow: "Reminder",
      heading: "Come say hi",
      bodyText: "You have 3 unread chats and 1 pending request waiting.",
      footerNote: "Custom footer.",
    });
    expect(preview.recipientEmail).toBe("reader@gmail.com");
    expect(preview.subject).toBe("Quick nudge from DropNote");
    expect(preview.html).toContain("/api/email/unsubscribe?token=");
    expect(preview.html).toContain("Open DropNote Inbox");

    // Send edited unread_reminder attaches RFC 8058 headers and logs metadata only
    const sendRes = await service.sendEmail(ADMIN, {
      targetType: "user",
      targetId: userId,
      templateKey: "unread_reminder",
      subject: "Quick nudge from DropNote",
      eyebrow: "Reminder",
      heading: "Come say hi",
      message: "You have 3 unread chats waiting — confidential-draft-body-marker.",
      footerNote: "Custom footer.",
      reason: "Support follow-up #12",
    });
    expect(sendRes.ok).toBe(true);
    expect(emailSender.sentMessages[0]?.to).toBe("reader@gmail.com");
    expect(emailSender.sentMessages[0]?.headers?.["List-Unsubscribe-Post"]).toBe(
      "List-Unsubscribe=One-Click",
    );
    expect(emailSender.sentMessages[0]?.headers?.["List-Unsubscribe"]).toContain(
      "/api/email/unsubscribe?token=",
    );

    const logs = await service.listAuditLogs({ action: "email_sent" });
    expect(logs.logs).toHaveLength(1);
    expect(JSON.stringify(logs.logs)).not.toContain("confidential-draft-body-marker");
  });

  it("lists, filters, revokes/restores/deletes anonymous devices and cleans idle devices with audit logs", async () => {
    const repo = new InMemoryAdminConsoleRepository();
    const service = new AdminConsoleService({ repo });
    const now = Date.now();
    const idleMs = now - 45 * 24 * 60 * 60 * 1000;

    const anonActive = "d1111111-1111-4111-8111-111111111111";
    const anonIdle = "d2222222-2222-4222-8222-222222222222";
    const linkedDev = "d3333333-3333-4333-8333-333333333333";

    repo.seedDevice({
      id: anonActive,
      userId: null,
      userEmail: null,
      platform: "ios-safari",
      revokedAt: null,
      lastSeenAt: now - 10_000,
      createdAt: now - 100_000,
      activeChatsCount: 2,
      abuseReportsCount: 1,
      activeCheckinsCount: 0,
      pushSubscriptionsCount: 1,
    });
    repo.seedDevice({
      id: anonIdle,
      userId: null,
      userEmail: null,
      platform: "android-chrome",
      revokedAt: null,
      lastSeenAt: idleMs,
      createdAt: idleMs - 100_000,
      activeChatsCount: 0,
      abuseReportsCount: 0,
      activeCheckinsCount: 0,
      pushSubscriptionsCount: 0,
    });
    repo.seedDevice({
      id: linkedDev,
      userId: "eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee",
      userEmail: "alice@gmail.com",
      platform: "macos-chrome",
      revokedAt: null,
      lastSeenAt: idleMs,
      createdAt: idleMs - 100_000,
      activeChatsCount: 1,
      abuseReportsCount: 0,
      activeCheckinsCount: 0,
      pushSubscriptionsCount: 1,
    });

    expect((await service.listDevices({})).devices).toHaveLength(3);
    expect((await service.listDevices({ filter: "anonymous" })).devices).toHaveLength(2);
    expect((await service.listDevices({ filter: "linked" })).devices).toHaveLength(1);
    expect((await service.listDevices({ filter: "idle", idleDays: 30 })).devices.map((d) => d.id)).toEqual([anonIdle]);
    expect((await service.listDevices({ search: "alice@gmail" })).devices.map((d) => d.id)).toEqual([linkedDev]);

    // Revoke with freezeChats
    const rev = await service.moderateDevice(ADMIN, {
      deviceId: anonActive,
      action: "revoke",
      freezeChats: true,
      reason: "Confirmed spam",
    });
    expect(rev.frozenChatsCount).toBe(2);
    expect((await service.listDevices({ filter: "revoked" })).devices.map((d) => d.id)).toEqual([anonActive]);

    // Restore device
    await service.moderateDevice(ADMIN, {
      deviceId: anonActive,
      action: "unrevoke",
      reason: "False positive",
    });
    expect((await service.listDevices({ filter: "revoked" })).devices).toHaveLength(0);

    // Block deleting email-linked device
    await expect(
      service.moderateDevice(ADMIN, { deviceId: linkedDev, action: "delete" }),
    ).rejects.toThrow(/linked/i);

    // Dry-run cleanup does not delete or audit
    const dry = await service.cleanupDevices(ADMIN, { idleDays: 30, dryRun: true });
    expect(dry.deletedCount).toBe(1);
    expect((await service.listDevices({})).devices).toHaveLength(3);
    expect((await service.listAuditLogs({ action: "devices_cleanup" })).logs).toHaveLength(0);

    // Real cleanup removes idle anonymous device and audits
    const real = await service.cleanupDevices(ADMIN, { idleDays: 30, dryRun: false });
    expect(real.deletedCount).toBe(1);
    expect((await service.listDevices({})).devices).toHaveLength(2);
    expect((await service.listAuditLogs({ action: "devices_cleanup" })).logs).toHaveLength(1);

    // Delete anonymous active device
    await service.moderateDevice(ADMIN, { deviceId: anonActive, action: "delete", reason: "Abuse purge" });
    expect((await service.listDevices({})).devices.map((d) => d.id)).toEqual([linkedDev]);
  });
});
