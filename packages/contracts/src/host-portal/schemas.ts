import { z } from "zod";
import { safeHttpUrlSchema, safeSpaceSlugSchema } from "../common/schemas";
import {
  poolOfferInputSchema,
  radarPoolSummarySchema,
  spaceClearOutputSchema,
} from "../radar/schemas";
import {
  spaceFeedListOutputSchema,
  spaceFeedModerationActionSchema,
  spaceFeedModerateOutputSchema,
} from "../spaces-feed/schemas";

export const hostBusinessTypeSchema = z.enum([
  "cafe",
  "bar",
  "university",
  "festival",
  "coworking",
  "library",
  "event",
  "other",
]);

export const hostPlanTierSchema = z.enum(["starter", "pro", "enterprise"]);
export const hostSubscriptionStatusSchema = z.enum([
  "trialing",
  "active",
  "past_due",
  "canceled",
]);
export const hostVerificationStatusSchema = z.enum(["unverified", "verified", "suspended"]);

export const hostOrganizationDtoSchema = z.object({
  id: z.string().uuid(),
  ownerHostUserId: z.string().uuid(),
  businessName: z.string(),
  businessType: hostBusinessTypeSchema,
  addressLine: z.string().nullable(),
  city: z.string().nullable(),
  country: z.string(),
  websiteUrl: z.string().nullable(),
  contactPhone: z.string().nullable(),
  taxOrRegId: z.string().nullable(),
  planTier: hostPlanTierSchema,
  subscriptionStatus: hostSubscriptionStatusSchema,
  verificationStatus: hostVerificationStatusSchema,
  verifiedAt: z.number().nullable(),
  verificationNote: z.string().nullable(),
  posProvider: z.string().nullable(),
  erpExternalRef: z.string().nullable(),
  createdAt: z.number(),
  updatedAt: z.number(),
});

export const hostPortalUserDtoSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  name: z.string(),
  hasPasskey: z.boolean(),
  passkeyCount: z.number().int(),
});

export const hostAuthSessionOutputSchema = z.object({
  authenticated: z.boolean(),
  user: hostPortalUserDtoSchema.nullable(),
  organization: hostOrganizationDtoSchema.nullable(),
});

export const hostOrgUpsertInputSchema = z.object({
  businessName: z.string().trim().min(2, "Enter your venue or business name.").max(120),
  businessType: hostBusinessTypeSchema.default("cafe"),
  addressLine: z.string().trim().max(160).nullable().optional(),
  city: z.string().trim().max(80).nullable().optional(),
  country: z.string().trim().min(2).max(4).optional().default("CH"),
  websiteUrl: safeHttpUrlSchema.nullable().optional(),
  contactPhone: z.string().trim().max(40).nullable().optional(),
  taxOrRegId: z.string().trim().max(64).nullable().optional(),
  planTier: hostPlanTierSchema.optional(),
  posProvider: z.string().trim().max(60).nullable().optional(),
  erpExternalRef: z.string().trim().max(80).nullable().optional(),
});

export const hostOrgUpsertOutputSchema = z.object({
  organization: hostOrganizationDtoSchema,
});

export const hostPortalSpacesListOutputSchema = z.object({
  organization: hostOrganizationDtoSchema.nullable(),
  spaces: z.array(radarPoolSummarySchema),
});

export const hostPortalSpaceCreateInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  name: z.string().trim().min(2).max(60),
  category: hostBusinessTypeSchema.default("cafe"),
  description: z.string().trim().min(4).max(200),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(50).max(5000).optional(),
  discoverableOnMap: z.boolean().optional(),
  requirePreapproval: z.boolean().optional(),
  checkinTtlMinutes: z.number().int().min(15).max(1440).optional(),
  endsAt: z.string().datetime().nullable().optional(),
  offer: poolOfferInputSchema.optional(),
});

export const hostPortalSpaceCreateOutputSchema = z.object({
  pool: radarPoolSummarySchema,
});

export const hostPortalSpaceSettingsInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  name: z.string().trim().min(2).max(60).optional(),
  category: hostBusinessTypeSchema.optional(),
  description: z.string().trim().min(4).max(200).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(50).max(5000).optional(),
  discoverableOnMap: z.boolean().optional(),
  requirePreapproval: z.boolean().optional(),
  feedPaused: z.boolean().optional(),
  checkinTtlMinutes: z.number().int().min(15).max(1440).optional(),
  endsAt: z.string().datetime().nullable().optional(),
});

export const hostPortalSpaceSettingsOutputSchema = z.object({
  ok: z.literal(true),
  pool: radarPoolSummarySchema,
});

export const hostPortalSpaceClearInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
});

export const hostPortalSpaceToggleInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  active: z.boolean(),
});

export const hostPortalSpaceDeleteInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
});

export const hostPortalOkOutputSchema = z.object({
  ok: z.literal(true),
});

export const hostPortalOfferUpsertInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  offer: poolOfferInputSchema,
});

export const hostPortalOfferDeleteInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  offerId: z.string().uuid(),
});

export const hostPortalFeedListInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  sort: z.enum(["recent", "top"]).optional(),
  includePending: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const hostPortalFeedModerateInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  action: spaceFeedModerationActionSchema,
  targetId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
  muteMinutes: z.number().int().min(5).max(10080).optional(),
});

export type HostBusinessTypeDto = z.infer<typeof hostBusinessTypeSchema>;
export type HostPlanTierDto = z.infer<typeof hostPlanTierSchema>;
export type HostSubscriptionStatusDto = z.infer<typeof hostSubscriptionStatusSchema>;
export type HostVerificationStatusDto = z.infer<typeof hostVerificationStatusSchema>;
export type HostOrganizationDto = z.infer<typeof hostOrganizationDtoSchema>;
export type HostPortalUserDto = z.infer<typeof hostPortalUserDtoSchema>;
export type HostAuthSessionOutput = z.infer<typeof hostAuthSessionOutputSchema>;
export type HostOrgUpsertInput = z.infer<typeof hostOrgUpsertInputSchema>;
export type HostOrgUpsertOutput = z.infer<typeof hostOrgUpsertOutputSchema>;
export type HostPortalSpacesListOutput = z.infer<typeof hostPortalSpacesListOutputSchema>;
export type HostPortalSpaceCreateInput = z.infer<typeof hostPortalSpaceCreateInputSchema>;
export type HostPortalSpaceCreateOutput = z.infer<typeof hostPortalSpaceCreateOutputSchema>;
export type HostPortalSpaceSettingsInput = z.infer<typeof hostPortalSpaceSettingsInputSchema>;
export type HostPortalSpaceSettingsOutput = z.infer<typeof hostPortalSpaceSettingsOutputSchema>;
export type HostPortalSpaceClearInput = z.infer<typeof hostPortalSpaceClearInputSchema>;
export type HostPortalSpaceToggleInput = z.infer<typeof hostPortalSpaceToggleInputSchema>;
export type HostPortalSpaceDeleteInput = z.infer<typeof hostPortalSpaceDeleteInputSchema>;
export type HostPortalOfferUpsertInput = z.infer<typeof hostPortalOfferUpsertInputSchema>;
export type HostPortalOfferDeleteInput = z.infer<typeof hostPortalOfferDeleteInputSchema>;
export type HostPortalFeedListInput = z.infer<typeof hostPortalFeedListInputSchema>;
export type HostPortalFeedModerateInput = z.infer<typeof hostPortalFeedModerateInputSchema>;
export type HostPortalSpaceClearOutput = z.infer<typeof spaceClearOutputSchema>;
export type HostPortalFeedListOutput = z.infer<typeof spaceFeedListOutputSchema>;
export type HostPortalFeedModerateOutput = z.infer<typeof spaceFeedModerateOutputSchema>;
