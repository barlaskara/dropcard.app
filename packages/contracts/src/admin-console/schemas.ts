import { z } from "zod";
import { airNoteDtoSchema, airNoteModerationActionSchema } from "../airnotes/schemas";
import {
  hostBusinessTypeSchema,
  hostOrganizationDtoSchema,
  hostVerificationStatusSchema,
} from "../host-portal/schemas";
import { radarPoolSummarySchema } from "../radar/schemas";
import {
  spaceFeedModerationActionSchema,
  spaceFeedPostDtoSchema,
} from "../spaces-feed/schemas";

export const consoleAdminRoleSchema = z.enum(["super_admin", "moderator"]);

export const consoleAdminUserDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  role: consoleAdminRoleSchema,
  hasPasskey: z.boolean(),
  passkeyCount: z.number().int(),
});

export const consoleAuthSessionOutputSchema = z.object({
  authenticated: z.boolean(),
  admin: consoleAdminUserDtoSchema.nullable(),
});

export const consoleOverviewOutputSchema = z.object({
  totalHostOrgs: z.number().int(),
  unverifiedHostOrgs: z.number().int(),
  verifiedHostOrgs: z.number().int(),
  suspendedHostOrgs: z.number().int(),
  openFeedPostsCount: z.number().int(),
  publicAirNotesCount: z.number().int(),
  recentReportsCount: z.number().int(),
  suspendedConsumerUsersCount: z.number().int(),
});

export const consoleHostOrgItemSchema = hostOrganizationDtoSchema.extend({
  ownerEmail: z.string(),
  spacesCount: z.number().int(),
});

export const consoleHostsListInputSchema = z.object({
  status: hostVerificationStatusSchema.optional(),
  search: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

export const consoleHostsListOutputSchema = z.object({
  organizations: z.array(consoleHostOrgItemSchema),
});

export const consoleHostReviewActionSchema = z.enum(["verify", "unverify", "suspend"]);

export const consoleHostReviewInputSchema = z.object({
  orgId: z.string().uuid(),
  action: consoleHostReviewActionSchema,
  note: z.string().trim().max(300).optional(),
});

export const consoleHostReviewOutputSchema = z.object({
  ok: z.literal(true),
  organization: hostOrganizationDtoSchema,
});

export const consoleOpenFeedListOutputSchema = z.object({
  posts: z.array(spaceFeedPostDtoSchema),
});

export const consoleOpenFeedModerateInputSchema = z.object({
  action: spaceFeedModerationActionSchema,
  targetId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
  muteMinutes: z.number().int().min(5).max(10080).optional(),
});

export const consoleOkActionOutputSchema = z.object({
  ok: z.literal(true),
});

export const consoleAirNotesListOutputSchema = z.object({
  notes: z.array(airNoteDtoSchema),
});

export const consoleAirNotesModerateInputSchema = z.object({
  action: airNoteModerationActionSchema,
  targetId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
});

export const consoleAbuseReportItemSchema = z.object({
  id: z.string().uuid(),
  targetKind: z.string(),
  targetId: z.string(),
  reason: z.string(),
  note: z.string().nullable(),
  reportedUserId: z.string().uuid().nullable(),
  reportedUserBannedAt: z.number().nullable(),
  reportedUserStrikeCount: z.number().int(),
  reportedDeviceId: z.string().uuid().nullable(),
  reportedDeviceRevokedAt: z.number().nullable(),
  createdAt: z.number(),
});

export const consoleSafetyReportsOutputSchema = z.object({
  reports: z.array(consoleAbuseReportItemSchema),
});

export const consoleUserBanInputSchema = z.object({
  userId: z.string().uuid(),
  action: z.enum(["suspend", "unban"]),
  reason: z.string().trim().max(200).optional(),
});

export const consoleAuditLogDtoSchema = z.object({
  id: z.string().uuid(),
  adminEmail: z.string(),
  action: z.string(),
  targetType: z.string(),
  targetId: z.string(),
  reason: z.string().nullable(),
  metadata: z.record(z.string(), z.unknown()).default({}),
  createdAt: z.number(),
});

export const consoleAuditLogsListInputSchema = z.object({
  action: z.string().trim().max(80).optional(),
  adminEmail: z.string().trim().max(120).optional(),
  limit: z.number().int().min(1).max(200).optional(),
});

export const consoleAuditLogsOutputSchema = z.object({
  logs: z.array(consoleAuditLogDtoSchema),
});

export const consoleUsersListInputSchema = z.object({
  search: z.string().trim().max(120).optional(),
  status: z.enum(["all", "active", "suspended"]).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const consoleUserItemSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  emailVerified: z.boolean(),
  role: z.enum(["user", "admin"]),
  strikeCount: z.number().int(),
  bannedAt: z.number().nullable(),
  banReason: z.string().nullable(),
  passkeyCount: z.number().int(),
  emailRemindersEnabled: z.boolean(),
  lastActiveAt: z.number().nullable(),
  createdAt: z.number(),
});

export const consoleUsersListOutputSchema = z.object({
  users: z.array(consoleUserItemSchema),
});

export const consoleDevicesFilterSchema = z.enum([
  "all",
  "anonymous",
  "linked",
  "revoked",
  "idle",
]);

export const consoleDevicesListInputSchema = z.object({
  search: z.string().trim().max(120).optional(),
  filter: consoleDevicesFilterSchema.optional(),
  idleDays: z.number().int().min(1).max(365).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const consoleDeviceItemSchema = z.object({
  id: z.string().uuid(),
  userId: z.string().uuid().nullable(),
  userEmail: z.string().nullable(),
  platform: z.string().nullable(),
  revokedAt: z.number().nullable(),
  lastSeenAt: z.number(),
  createdAt: z.number(),
  activeChatsCount: z.number().int(),
  abuseReportsCount: z.number().int(),
  activeCheckinsCount: z.number().int(),
  pushSubscriptionsCount: z.number().int(),
});

export const consoleDevicesListOutputSchema = z.object({
  devices: z.array(consoleDeviceItemSchema),
});

export const consoleDeviceModerateActionSchema = z.enum([
  "revoke",
  "unrevoke",
  "delete",
]);

export const consoleDeviceModerateInputSchema = z.object({
  deviceId: z.string().uuid(),
  action: consoleDeviceModerateActionSchema,
  freezeChats: z.boolean().optional(),
  reason: z.string().trim().max(200).optional(),
});

export const consoleDeviceModerateOutputSchema = z.object({
  ok: z.literal(true),
  action: consoleDeviceModerateActionSchema,
  frozenChatsCount: z.number().int(),
});

export const consoleDevicesCleanupInputSchema = z.object({
  idleDays: z.number().int().min(1).max(365).optional(),
  dryRun: z.boolean().optional(),
});

export const consoleDevicesCleanupOutputSchema = z.object({
  ok: z.literal(true),
  dryRun: z.boolean(),
  idleDays: z.number().int(),
  deletedCount: z.number().int(),
});

export const consoleOperatorItemSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  role: consoleAdminRoleSchema,
  isEnvRoot: z.boolean(),
  bannedAt: z.number().nullable(),
  passkeyCount: z.number().int(),
  createdAt: z.number(),
});

export const consoleOperatorsListOutputSchema = z.object({
  operators: z.array(consoleOperatorItemSchema),
});

export const consoleOperatorUpdateInputSchema = z.object({
  email: z.string().trim().email().max(160),
  role: consoleAdminRoleSchema.default("moderator"),
  banned: z.boolean().optional(),
  reason: z.string().trim().max(200).optional(),
});

export const consoleOperatorUpdateOutputSchema = z.object({
  ok: z.literal(true),
  operator: consoleOperatorItemSchema,
});

export const consoleSpaceItemSchema = radarPoolSummarySchema.extend({
  hostOrgId: z.string().uuid().nullable(),
  hostBusinessName: z.string().nullable(),
  hostOwnerEmail: z.string().nullable(),
  hostVerificationStatus: hostVerificationStatusSchema.nullable(),
});

export const consoleSpacesListInputSchema = z.object({
  orgId: z.string().uuid().optional(),
  search: z.string().trim().max(80).optional(),
});

export const consoleSpacesListOutputSchema = z.object({
  spaces: z.array(consoleSpaceItemSchema),
});

export const consoleSpaceUpdateInputSchema = z.object({
  spaceId: z.string().uuid(),
  name: z.string().trim().min(2).max(60).optional(),
  category: hostBusinessTypeSchema.optional(),
  description: z.string().trim().min(4).max(200).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(5000).optional(),
  discoverableOnMap: z.boolean().optional(),
  active: z.boolean().optional(),
  requirePreapproval: z.boolean().optional(),
  feedPaused: z.boolean().optional(),
  checkinTtlMinutes: z.number().int().min(15).max(1440).optional(),
  endsAt: z.string().datetime().nullable().optional(),
  reason: z.string().trim().max(200).optional(),
});

export const consoleSpaceUpdateOutputSchema = z.object({
  ok: z.literal(true),
  space: consoleSpaceItemSchema,
});

export const consoleJobKeySchema = z.enum(["email_unread_reminders", "db_purge"]);
export const consoleJobScheduleKindSchema = z.enum(["interval_minutes", "daily_utc"]);
export const consoleJobStatusSchema = z.enum(["ok", "partial", "error", "skipped"]);

export const consoleJobConfigDtoSchema = z.object({
  jobKey: consoleJobKeySchema,
  label: z.string(),
  description: z.string(),
  enabled: z.boolean(),
  scheduleKind: consoleJobScheduleKindSchema,
  intervalMinutes: z.number().int(),
  runHourUtc: z.number().int().min(0).max(23).nullable(),
  batchSize: z.number().int().min(1).max(50),
  params: z.record(z.string(), z.unknown()),
  lastRunAt: z.string().nullable(),
  lastStatus: consoleJobStatusSchema.nullable(),
  lastSummary: z.record(z.string(), z.unknown()).nullable(),
  nextRunAt: z.string().nullable(),
  updatedByEmail: z.string().nullable(),
  updatedAt: z.string(),
});

export const consoleJobsListOutputSchema = z.object({
  jobs: z.array(consoleJobConfigDtoSchema),
});

export const consoleJobUpdateInputSchema = z.object({
  jobKey: consoleJobKeySchema,
  enabled: z.boolean().optional(),
  scheduleKind: consoleJobScheduleKindSchema.optional(),
  intervalMinutes: z.number().int().min(15).max(10080).optional(),
  runHourUtc: z.number().int().min(0).max(23).nullable().optional(),
  batchSize: z.number().int().min(1).max(50).optional(),
  inactiveDays: z.number().int().min(1).max(90).optional(),
  cooldownDays: z.number().int().min(1).max(90).optional(),
});

export const consoleJobUpdateOutputSchema = z.object({
  ok: z.literal(true),
  job: consoleJobConfigDtoSchema,
});

export const consoleJobRunInputSchema = z.object({
  jobKey: consoleJobKeySchema,
  dryRun: z.boolean().optional(),
});

export const consoleJobRunOutputSchema = z.object({
  ok: z.literal(true),
  jobKey: consoleJobKeySchema,
  dryRun: z.boolean(),
  status: consoleJobStatusSchema,
  summary: z.record(z.string(), z.unknown()),
});

export const consoleSendEmailTemplateKeySchema = z.enum([
  "admin_notice",
  "host_followup",
  "enforcement_notice",
  "welcome",
  "passkey_changed",
  "account_deleted",
  "unread_reminder",
]);

export const consoleSendEmailInputSchema = z.object({
  targetType: z.enum(["user", "host_org"]),
  targetId: z.string().uuid(),
  templateKey: consoleSendEmailTemplateKeySchema,
  subject: z.string().trim().min(3).max(160).optional(),
  eyebrow: z.string().trim().min(2).max(60).optional(),
  heading: z.string().trim().min(3).max(120).optional(),
  message: z.string().trim().min(5).max(4000),
  footerNote: z.string().trim().max(300).nullable().optional(),
  reason: z.string().trim().max(200).optional(),
});

export const consoleSendEmailOutputSchema = z.object({
  ok: z.literal(true),
  messageId: z.string().nullable(),
});

export const consolePrepareEmailInputSchema = z.object({
  targetType: z.enum(["user", "host_org"]),
  targetId: z.string().uuid(),
  templateKey: consoleSendEmailTemplateKeySchema,
});

export const consolePrepareEmailOutputSchema = z.object({
  ok: z.literal(true),
  recipient: z.object({
    targetType: z.enum(["user", "host_org"]),
    targetId: z.string().uuid(),
    email: z.string(),
    displayLabel: z.string(),
    statusBadge: z.string(),
    summary: z.string(),
  }),
  templateKey: consoleSendEmailTemplateKeySchema,
  isCustomizedTemplate: z.boolean(),
  draft: z.object({
    subject: z.string(),
    eyebrow: z.string(),
    heading: z.string(),
    bodyText: z.string(),
    footerNote: z.string().nullable(),
  }),
  resolvedVariables: z.record(z.string(), z.string()),
  warnings: z.array(z.string()),
  preview: z.object({
    subject: z.string(),
    html: z.string(),
    text: z.string(),
  }),
});

export const consolePreviewSendEmailInputSchema = z.object({
  targetType: z.enum(["user", "host_org"]),
  targetId: z.string().uuid(),
  templateKey: consoleSendEmailTemplateKeySchema,
  subject: z.string().trim().min(1).max(160),
  eyebrow: z.string().trim().min(1).max(60).optional(),
  heading: z.string().trim().min(1).max(120).optional(),
  bodyText: z.string().trim().min(1).max(4000),
  footerNote: z.string().trim().max(300).nullable().optional(),
});

export const consolePreviewSendEmailOutputSchema = z.object({
  ok: z.literal(true),
  recipientEmail: z.string(),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});

export const consoleEmailTemplateKeySchema = z.enum([
  "otp_login",
  "welcome",
  "passkey_changed",
  "account_deleted",
  "enforcement_notice",
  "unread_reminder",
]);

export const consoleEmailTemplateDefaultsSchema = z.object({
  subject: z.string(),
  eyebrow: z.string(),
  heading: z.string(),
  bodyText: z.string(),
  footerNote: z.string().nullable(),
});

export const consoleEmailTokenMetaSchema = z.object({
  token: z.string(),
  label: z.string(),
  description: z.string(),
  sampleValue: z.string(),
  required: z.boolean(),
});

export const consoleEmailTemplateItemSchema = z.object({
  key: consoleEmailTemplateKeySchema,
  label: z.string(),
  description: z.string(),
  isCustomized: z.boolean(),
  requiredTokens: z.array(z.string()),
  allowedTokens: z.array(z.string()),
  forbiddenTokens: z.array(z.string()),
  tokenMeta: z.array(consoleEmailTokenMetaSchema),
  subject: z.string(),
  eyebrow: z.string(),
  heading: z.string(),
  bodyText: z.string(),
  footerNote: z.string().nullable(),
  defaults: consoleEmailTemplateDefaultsSchema,
  updatedByEmail: z.string().nullable(),
  updatedAt: z.string().nullable(),
  previewSubject: z.string(),
  previewHtml: z.string(),
  previewText: z.string(),
});

export const consoleEmailTemplatesListOutputSchema = z.object({
  templates: z.array(consoleEmailTemplateItemSchema),
});

export const consoleEmailTemplateUpdateInputSchema = z.object({
  key: consoleEmailTemplateKeySchema,
  subject: z.string().trim().min(3).max(160),
  eyebrow: z.string().trim().min(2).max(60),
  heading: z.string().trim().min(3).max(120),
  bodyText: z.string().trim().min(10).max(4000),
  footerNote: z.string().trim().max(300).nullable().optional(),
});

export const consoleEmailTemplateUpdateOutputSchema = z.object({
  ok: z.literal(true),
  template: consoleEmailTemplateItemSchema,
});

export const consoleEmailTemplateResetInputSchema = z.object({
  key: consoleEmailTemplateKeySchema,
});

export const consoleEmailTemplatePreviewInputSchema = z.object({
  key: consoleEmailTemplateKeySchema,
  subject: z.string().trim().min(1).max(160),
  eyebrow: z.string().trim().min(1).max(60),
  heading: z.string().trim().min(1).max(120),
  bodyText: z.string().trim().min(1).max(4000),
  footerNote: z.string().trim().max(300).nullable().optional(),
});

export const consoleEmailTemplatePreviewOutputSchema = z.object({
  ok: z.literal(true),
  subject: z.string(),
  html: z.string(),
  text: z.string(),
});

export const consoleEmailTemplateTestSendInputSchema = consoleEmailTemplatePreviewInputSchema;

export const consoleEmailTemplateTestSendOutputSchema = z.object({
  ok: z.literal(true),
  sentTo: z.string(),
  provider: z.string(),
  messageId: z.string().nullable(),
});

export const consoleEmailSettingKeySchema = z.enum([
  "provider",
  "smtp_host",
  "smtp_port",
  "smtp_secure",
  "smtp_user",
  "smtp_pass",
  "email_from",
  "email_reply_to",
  "email_audit_bcc",
  "safety_appeal_email",
]);

export const consoleEmailSettingSourceSchema = z.enum(["db", "env", "default"]);

export const consoleEmailSettingItemSchema = z.object({
  key: consoleEmailSettingKeySchema,
  label: z.string(),
  description: z.string(),
  isSecret: z.boolean(),
  value: z.string().nullable(),
  hasValue: z.boolean(),
  maskedPreview: z.string().nullable(),
  source: consoleEmailSettingSourceSchema,
  updatedByEmail: z.string().nullable(),
  updatedAt: z.string().nullable(),
});

export const consoleEmailSettingsGetOutputSchema = z.object({
  encryptionKeyConfigured: z.boolean(),
  effectiveProvider: z.enum(["smtp", "console"]),
  items: z.array(consoleEmailSettingItemSchema),
});

export const consoleEmailSettingsUpdateInputSchema = z.object({
  provider: z.enum(["", "smtp", "console"]).optional(),
  smtpHost: z.string().trim().max(253).optional(),
  smtpPort: z.number().int().min(1).max(65535).nullable().optional(),
  smtpSecure: z.boolean().nullable().optional(),
  smtpUser: z.string().trim().max(200).optional(),
  smtpPass: z.string().max(500).optional(),
  emailFrom: z.string().trim().max(200).optional(),
  emailReplyTo: z.string().trim().max(160).optional(),
  emailAuditBcc: z.string().trim().max(160).optional(),
  safetyAppealEmail: z.string().trim().max(160).optional(),
});

export const consoleEmailSettingsUpdateOutputSchema = z.object({
  ok: z.literal(true),
  settings: consoleEmailSettingsGetOutputSchema,
});

export const consoleEmailSettingsResetInputSchema = z.object({
  keys: z.array(consoleEmailSettingKeySchema).min(1).max(10).optional(),
});

export const consoleEmailSettingsTestInputSchema = consoleEmailSettingsUpdateInputSchema.extend({
  sendTestEmail: z.boolean().optional(),
});

export const consoleEmailSettingsTestOutputSchema = z.object({
  ok: z.boolean(),
  provider: z.enum(["smtp", "console"]),
  verified: z.boolean(),
  messageId: z.string().nullable(),
  detail: z.string(),
});

export type ConsoleAdminRoleDto = z.infer<typeof consoleAdminRoleSchema>;
export type ConsoleAdminUserDto = z.infer<typeof consoleAdminUserDtoSchema>;
export type ConsoleAuthSessionOutput = z.infer<typeof consoleAuthSessionOutputSchema>;
export type ConsoleOverviewOutput = z.infer<typeof consoleOverviewOutputSchema>;
export type ConsoleHostOrgItemDto = z.infer<typeof consoleHostOrgItemSchema>;
export type ConsoleHostsListInput = z.infer<typeof consoleHostsListInputSchema>;
export type ConsoleHostsListOutput = z.infer<typeof consoleHostsListOutputSchema>;
export type ConsoleHostReviewActionDto = z.infer<typeof consoleHostReviewActionSchema>;
export type ConsoleHostReviewInput = z.infer<typeof consoleHostReviewInputSchema>;
export type ConsoleHostReviewOutput = z.infer<typeof consoleHostReviewOutputSchema>;
export type ConsoleOpenFeedListOutput = z.infer<typeof consoleOpenFeedListOutputSchema>;
export type ConsoleOpenFeedModerateInput = z.infer<typeof consoleOpenFeedModerateInputSchema>;
export type ConsoleAirNotesListOutput = z.infer<typeof consoleAirNotesListOutputSchema>;
export type ConsoleAirNotesModerateInput = z.infer<typeof consoleAirNotesModerateInputSchema>;
export type ConsoleAbuseReportItemDto = z.infer<typeof consoleAbuseReportItemSchema>;
export type ConsoleSafetyReportsOutput = z.infer<typeof consoleSafetyReportsOutputSchema>;
export type ConsoleUserBanInput = z.infer<typeof consoleUserBanInputSchema>;
export type ConsoleAuditLogDto = z.infer<typeof consoleAuditLogDtoSchema>;
export type ConsoleAuditLogsListInput = z.infer<typeof consoleAuditLogsListInputSchema>;
export type ConsoleAuditLogsOutput = z.infer<typeof consoleAuditLogsOutputSchema>;
export type ConsoleUsersListInput = z.infer<typeof consoleUsersListInputSchema>;
export type ConsoleUserItemDto = z.infer<typeof consoleUserItemSchema>;
export type ConsoleUsersListOutput = z.infer<typeof consoleUsersListOutputSchema>;
export type ConsoleDevicesFilterDto = z.infer<typeof consoleDevicesFilterSchema>;
export type ConsoleDevicesListInput = z.infer<typeof consoleDevicesListInputSchema>;
export type ConsoleDeviceItemDto = z.infer<typeof consoleDeviceItemSchema>;
export type ConsoleDevicesListOutput = z.infer<typeof consoleDevicesListOutputSchema>;
export type ConsoleDeviceModerateActionDto = z.infer<typeof consoleDeviceModerateActionSchema>;
export type ConsoleDeviceModerateInput = z.infer<typeof consoleDeviceModerateInputSchema>;
export type ConsoleDeviceModerateOutput = z.infer<typeof consoleDeviceModerateOutputSchema>;
export type ConsoleDevicesCleanupInput = z.infer<typeof consoleDevicesCleanupInputSchema>;
export type ConsoleDevicesCleanupOutput = z.infer<typeof consoleDevicesCleanupOutputSchema>;
export type ConsoleOperatorItemDto = z.infer<typeof consoleOperatorItemSchema>;
export type ConsoleOperatorsListOutput = z.infer<typeof consoleOperatorsListOutputSchema>;
export type ConsoleOperatorUpdateInput = z.infer<typeof consoleOperatorUpdateInputSchema>;
export type ConsoleOperatorUpdateOutput = z.infer<typeof consoleOperatorUpdateOutputSchema>;
export type ConsoleSpaceItemDto = z.infer<typeof consoleSpaceItemSchema>;
export type ConsoleSpacesListInput = z.infer<typeof consoleSpacesListInputSchema>;
export type ConsoleSpacesListOutput = z.infer<typeof consoleSpacesListOutputSchema>;
export type ConsoleSpaceUpdateInput = z.infer<typeof consoleSpaceUpdateInputSchema>;
export type ConsoleSpaceUpdateOutput = z.infer<typeof consoleSpaceUpdateOutputSchema>;
export type ConsoleJobKey = z.infer<typeof consoleJobKeySchema>;
export type ConsoleJobScheduleKind = z.infer<typeof consoleJobScheduleKindSchema>;
export type ConsoleJobStatus = z.infer<typeof consoleJobStatusSchema>;
export type ConsoleJobConfigDto = z.infer<typeof consoleJobConfigDtoSchema>;
export type ConsoleJobsListOutput = z.infer<typeof consoleJobsListOutputSchema>;
export type ConsoleJobUpdateInput = z.infer<typeof consoleJobUpdateInputSchema>;
export type ConsoleJobUpdateOutput = z.infer<typeof consoleJobUpdateOutputSchema>;
export type ConsoleJobRunInput = z.infer<typeof consoleJobRunInputSchema>;
export type ConsoleJobRunOutput = z.infer<typeof consoleJobRunOutputSchema>;
export type ConsoleSendEmailTemplateKey = z.infer<typeof consoleSendEmailTemplateKeySchema>;
export type ConsoleSendEmailInput = z.infer<typeof consoleSendEmailInputSchema>;
export type ConsoleSendEmailOutput = z.infer<typeof consoleSendEmailOutputSchema>;
export type ConsolePrepareEmailInput = z.infer<typeof consolePrepareEmailInputSchema>;
export type ConsolePrepareEmailOutput = z.infer<typeof consolePrepareEmailOutputSchema>;
export type ConsolePreviewSendEmailInput = z.infer<typeof consolePreviewSendEmailInputSchema>;
export type ConsolePreviewSendEmailOutput = z.infer<typeof consolePreviewSendEmailOutputSchema>;
export type ConsoleEmailTokenMetaDto = z.infer<typeof consoleEmailTokenMetaSchema>;
export type ConsoleEmailTemplateKey = z.infer<typeof consoleEmailTemplateKeySchema>;
export type ConsoleEmailTemplateDefaultsDto = z.infer<typeof consoleEmailTemplateDefaultsSchema>;
export type ConsoleEmailTemplateItemDto = z.infer<typeof consoleEmailTemplateItemSchema>;
export type ConsoleEmailTemplatesListOutput = z.infer<typeof consoleEmailTemplatesListOutputSchema>;
export type ConsoleEmailTemplateUpdateInput = z.infer<typeof consoleEmailTemplateUpdateInputSchema>;
export type ConsoleEmailTemplateUpdateOutput = z.infer<typeof consoleEmailTemplateUpdateOutputSchema>;
export type ConsoleEmailTemplateResetInput = z.infer<typeof consoleEmailTemplateResetInputSchema>;
export type ConsoleEmailTemplatePreviewInput = z.infer<typeof consoleEmailTemplatePreviewInputSchema>;
export type ConsoleEmailTemplatePreviewOutput = z.infer<typeof consoleEmailTemplatePreviewOutputSchema>;
export type ConsoleEmailTemplateTestSendInput = z.infer<typeof consoleEmailTemplateTestSendInputSchema>;
export type ConsoleEmailTemplateTestSendOutput = z.infer<typeof consoleEmailTemplateTestSendOutputSchema>;
export type ConsoleEmailSettingKey = z.infer<typeof consoleEmailSettingKeySchema>;
export type ConsoleEmailSettingSource = z.infer<typeof consoleEmailSettingSourceSchema>;
export type ConsoleEmailSettingItemDto = z.infer<typeof consoleEmailSettingItemSchema>;
export type ConsoleEmailSettingsGetOutput = z.infer<typeof consoleEmailSettingsGetOutputSchema>;
export type ConsoleEmailSettingsUpdateInput = z.infer<typeof consoleEmailSettingsUpdateInputSchema>;
export type ConsoleEmailSettingsUpdateOutput = z.infer<typeof consoleEmailSettingsUpdateOutputSchema>;
export type ConsoleEmailSettingsResetInput = z.infer<typeof consoleEmailSettingsResetInputSchema>;
export type ConsoleEmailSettingsTestInput = z.infer<typeof consoleEmailSettingsTestInputSchema>;
export type ConsoleEmailSettingsTestOutput = z.infer<typeof consoleEmailSettingsTestOutputSchema>;
