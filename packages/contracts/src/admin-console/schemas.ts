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

export const consoleAdminUserDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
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
  createdAt: z.number(),
});

export const consoleAuditLogsOutputSchema = z.object({
  logs: z.array(consoleAuditLogDtoSchema),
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
export type ConsoleAuditLogsOutput = z.infer<typeof consoleAuditLogsOutputSchema>;
export type ConsoleSpaceItemDto = z.infer<typeof consoleSpaceItemSchema>;
export type ConsoleSpacesListInput = z.infer<typeof consoleSpacesListInputSchema>;
export type ConsoleSpacesListOutput = z.infer<typeof consoleSpacesListOutputSchema>;
export type ConsoleSpaceUpdateInput = z.infer<typeof consoleSpaceUpdateInputSchema>;
export type ConsoleSpaceUpdateOutput = z.infer<typeof consoleSpaceUpdateOutputSchema>;
