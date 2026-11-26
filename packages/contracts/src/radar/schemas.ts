import { z } from "zod";
import {
  avatarConfigSchema,
  genderOptionSchema,
  radarBalanceSchema,
  safeAnonTokenSchema,
  safeSpaceSlugSchema,
} from "../common/schemas";

export const HI_ALLOWANCE = 10;
export const DM_ALLOWANCE = 3;
export const HI_REFUND_MS = 24 * 60 * 60 * 1000;
export const DM_REFUND_MS = 24 * 60 * 60 * 1000;
export const MAX_RADAR_RADIUS_KM = 50;
export const DEFAULT_RADAR_RADIUS_KM = 15;
export const DEFAULT_MIN_AGE = 18;
export const DEFAULT_MAX_AGE = 99;

/** Rounds a coordinate strictly to 2 decimal places (~1.1 km accuracy) to protect exact addresses. */
export function roundCoarseCoord(val: number): number {
  return Math.round(val * 100) / 100;
}

export const poolOfferInputSchema = z.object({
  title: z.string().trim().min(1).max(80),
  discountLabel: z.string().trim().min(1).max(24),
  code: z.string().trim().min(2).max(24),
  terms: z.string().trim().min(1).max(160),
  active: z.boolean().default(true),
});

export const poolOfferDtoSchema = poolOfferInputSchema.extend({
  redemptions: z.number(),
});

export const sharedSpaceRefSchema = z.object({
  id: z.string(),
  name: z.string(),
});

export const radarPoolSummarySchema = z.object({
  id: z.string(),
  dbId: z.string().optional(),
  name: z.string(),
  category: z.string(),
  blurb: z.string(),
  hostedByMe: z.boolean(),
  active: z.boolean(),
  createdAt: z.number(),
  liveVisitors: z.number().optional(),
  offer: poolOfferDtoSchema.optional(),
});

export const radarLocationDtoSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  label: z.string(),
});

export const radarFiltersDtoSchema = z.object({
  genders: z.array(genderOptionSchema),
  minAge: z.number(),
  maxAge: z.number(),
});

export const radarPeerDtoSchema = z.object({
  id: z.string(),
  avatarSeed: z.string(),
  avatarMode: z.enum(["photo", "cartoon"]),
  photoUrl: z.string().nullable(),
  avatarConfig: avatarConfigSchema.nullable(),
  displayHint: z.string(),
  age: z.number().nullable(),
  gender: genderOptionSchema.nullable(),
  bio: z.string().nullable(),
  interests: z.array(z.string()),
  caption: z.string(),
  pool: z.string(),
  sharedSpaces: z.array(sharedSpaceRefSchema),
  presence: z.enum(["active", "idle"]),
  anonymity: z.number(),
  registered: z.boolean(),
  distanceKm: z.number().nullable(),
  locationLabel: z.string().nullable(),
  alreadySentByMe: z.boolean(),
  dmSentByMe: z.boolean(),
  mutualChatId: z.string().nullable(),
  lastSeenAt: z.number(),
});

export const spaceCheckinInputSchema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  shortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  joinedSpaceIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  activeSpaceIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  caption: z.string().max(60).optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  avatarConfig: avatarConfigSchema.optional(),
  displayHint: z.string().max(32).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationLabel: z.string().trim().max(60).optional(),
  clearLocation: z.boolean().optional(),
  radiusKm: z.number().min(1).max(MAX_RADAR_RADIUS_KM).optional(),
  filterGenders: z.array(genderOptionSchema).max(4).optional(),
  filterMinAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
  filterMaxAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
});

export const spaceCheckinOutputSchema = z.object({
  ok: z.literal(true),
  liveVisitors: z.number(),
  liveVisitorsBySpace: z.record(z.string(), z.number()),
  missingShortIds: z.array(z.string()),
  balance: radarBalanceSchema,
});

export const spaceCheckoutInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  leave: z.boolean().optional().default(false),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceCheckoutOutputSchema = z.object({
  ok: z.literal(true),
  shortId: z.string(),
  liveVisitors: z.number(),
  activeSpaceIds: z.array(z.string()).optional(),
  joinedSpaceIds: z.array(z.string()).optional(),
});

export const spaceCreateInputSchema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  name: z.string().trim().min(2).max(60),
  category: z.string().trim().max(24).optional(),
  blurb: z.string().trim().max(240).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(5000).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  offer: poolOfferInputSchema.nullable().optional(),
});

export const spaceCreateOutputSchema = z.object({
  pool: radarPoolSummarySchema,
});

export const spaceDeleteInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceDeleteOutputSchema = z.object({
  ok: z.literal(true),
  checkedOutCount: z.number(),
});

export const spaceDmInputSchema = z.object({
  toDeviceId: z.string().uuid(),
  note: z.string().trim().min(2, "Write a short opening note first.").max(240),
  spaceName: z.string().trim().max(48).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceDmOutputSchema = z.object({
  status: z.enum(["connected", "pending"]),
  chatId: z.string().nullable(),
  requestId: z.string().nullable(),
  balance: radarBalanceSchema,
});

export const spaceHiInputSchema = z.object({
  toDeviceId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceHiOutputSchema = z.object({
  status: z.enum(["sent", "mutual"]),
  chatId: z.string().nullable(),
  balance: radarBalanceSchema,
});

export const spaceLookupInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceLookupOutputSchema = z.discriminatedUnion("found", [
  z.object({
    found: z.literal(false),
    reason: z.enum(["not_found", "expired", "reserved"]),
  }),
  z.object({
    found: z.literal(true),
    pool: radarPoolSummarySchema,
  }),
]);

export const spaceOfferInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  offer: poolOfferInputSchema.nullable(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceOfferOutputSchema = z.object({
  ok: z.literal(true),
  persisted: z.boolean(),
});

export const spacePeersInputSchema = z.object({
  shortId: safeSpaceSlugSchema.optional(),
  shortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().min(1).max(MAX_RADAR_RADIUS_KM).optional(),
  filterGenders: z.array(genderOptionSchema).max(4).optional(),
  filterMinAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
  filterMaxAge: z.number().int().min(DEFAULT_MIN_AGE).max(DEFAULT_MAX_AGE).optional(),
});

export const spacePeersOutputSchema = z.object({
  peers: z.array(radarPeerDtoSchema),
  balance: radarBalanceSchema,
  myLocation: radarLocationDtoSchema.nullable(),
  radiusKm: z.number(),
  filters: radarFiltersDtoSchema,
  needsLocation: z.boolean(),
  openNeedsLocation: z.boolean(),
  allPaused: z.boolean(),
  missingShortIds: z.array(z.string()),
  pausedByHostShortIds: z.array(z.string()),
});

export const spaceRedeemInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  contextKey: z.string().trim().min(1).max(80),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceRedeemOutputSchema = z.object({
  ok: z.boolean(),
  alreadyRedeemed: z.boolean().optional(),
  redemptions: z.number(),
});

export const spaceSnapshotInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
  joinedShortIds: z.array(safeSpaceSlugSchema).max(30).optional(),
});

export const spaceSnapshotOutputSchema = z.object({
  pools: z.array(radarPoolSummarySchema),
  missingShortIds: z.array(z.string()),
});

export const spaceToggleInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  active: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const spaceToggleOutputSchema = z.object({
  ok: z.literal(true),
});

export type PoolOfferInputDto = z.infer<typeof poolOfferInputSchema>;
export type PoolOfferDto = z.infer<typeof poolOfferDtoSchema>;
export type RadarPoolSummaryDto = z.infer<typeof radarPoolSummarySchema>;
export type RadarPeerDto = z.infer<typeof radarPeerDtoSchema>;
export type SpaceCheckinInput = z.infer<typeof spaceCheckinInputSchema>;
export type SpaceCheckinOutput = z.infer<typeof spaceCheckinOutputSchema>;
export type SpaceCheckoutInput = z.infer<typeof spaceCheckoutInputSchema>;
export type SpaceCheckoutOutput = z.infer<typeof spaceCheckoutOutputSchema>;
export type SpaceCreateInput = z.infer<typeof spaceCreateInputSchema>;
export type SpaceCreateOutput = z.infer<typeof spaceCreateOutputSchema>;
export type SpaceDeleteInput = z.infer<typeof spaceDeleteInputSchema>;
export type SpaceDeleteOutput = z.infer<typeof spaceDeleteOutputSchema>;
export type SpaceDmInput = z.infer<typeof spaceDmInputSchema>;
export type SpaceDmOutput = z.infer<typeof spaceDmOutputSchema>;
export type SpaceHiInput = z.infer<typeof spaceHiInputSchema>;
export type SpaceHiOutput = z.infer<typeof spaceHiOutputSchema>;
export type SpaceLookupInput = z.infer<typeof spaceLookupInputSchema>;
export type SpaceLookupOutput = z.infer<typeof spaceLookupOutputSchema>;
export type SpaceOfferInput = z.infer<typeof spaceOfferInputSchema>;
export type SpaceOfferOutput = z.infer<typeof spaceOfferOutputSchema>;
export type SpacePeersInput = z.infer<typeof spacePeersInputSchema>;
export type SpacePeersOutput = z.infer<typeof spacePeersOutputSchema>;
export type SpaceRedeemInput = z.infer<typeof spaceRedeemInputSchema>;
export type SpaceRedeemOutput = z.infer<typeof spaceRedeemOutputSchema>;
export type SpaceSnapshotInput = z.infer<typeof spaceSnapshotInputSchema>;
export type SpaceSnapshotOutput = z.infer<typeof spaceSnapshotOutputSchema>;
export type SpaceToggleInput = z.infer<typeof spaceToggleInputSchema>;
export type SpaceToggleOutput = z.infer<typeof spaceToggleOutputSchema>;
