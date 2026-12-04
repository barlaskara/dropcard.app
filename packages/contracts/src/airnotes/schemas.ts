import { z } from "zod";
import { avatarConfigSchema } from "../common/schemas";
import { feedVoteValueSchema } from "../spaces-feed/schemas";

export const AIRNOTE_MIN_RADIUS_M = 25;
export const AIRNOTE_MAX_RADIUS_M = 1000;
export const AIRNOTE_MAX_EXPIRY_DAYS = 90;
export const AIRNOTE_DEFAULT_EXPIRY_DAYS = 30;

export const airNoteVisibilitySchema = z.enum(["public", "friends", "private"]);
export const airNoteStatusSchema = z.enum(["active", "hidden", "removed"]);
export const airNoteModerationActionSchema = z.enum([
  "hide_note",
  "delete_note",
  "hide_comment",
  "delete_comment",
]);

export const airNoteDtoSchema = z.object({
  id: z.string().uuid(),
  visibility: airNoteVisibilitySchema,
  placeLabel: z.string().nullable(),
  lat: z.number(),
  lng: z.number(),
  radiusM: z.number().int(),
  distanceM: z.number().int().nullable(),
  unlocked: z.boolean(),
  isMine: z.boolean(),
  body: z.string().nullable(),
  authorDisplayHint: z.string().nullable(),
  authorAvatarSeed: z.string().nullable(),
  authorAvatarConfig: avatarConfigSchema.nullable(),
  status: airNoteStatusSchema,
  upvotes: z.number().int(),
  downvotes: z.number().int(),
  score: z.number().int(),
  myVote: feedVoteValueSchema,
  commentsCount: z.number().int(),
  expiresAt: z.number(),
  editedAt: z.number().nullable().optional(),
  createdAt: z.number(),
});

export const airNoteCommentDtoSchema = z.object({
  id: z.string().uuid(),
  airNoteId: z.string().uuid(),
  authorDisplayHint: z.string(),
  authorAvatarSeed: z.string(),
  authorAvatarConfig: avatarConfigSchema.nullable(),
  isMine: z.boolean(),
  body: z.string(),
  status: airNoteStatusSchema,
  editedAt: z.number().nullable().optional(),
  createdAt: z.number(),
});

export const airNotesNearbyInputSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(5000).optional(),
  discoveryRadiusKm: z.number().min(0.2).max(50).optional(),
  visibilityFilter: z.enum(["all", "public", "friends", "mine"]).optional(),
  sort: z.enum(["nearest", "recent", "top"]).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});

export const airNotesNearbyOutputSchema = z.object({
  notes: z.array(airNoteDtoSchema),
  canCreate: z.boolean(),
  canModerate: z.boolean(),
  unlockedCount: z.number().int(),
  lockedCount: z.number().int(),
});

export const airNotesMineOutputSchema = z.object({
  notes: z.array(airNoteDtoSchema),
});

export const airNoteCreateInputSchema = z.object({
  body: z.string().trim().min(1, "Write an AirNote before dropping.").max(500),
  placeLabel: z.string().trim().min(1).max(80).nullable().optional(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  radiusM: z.number().int().min(AIRNOTE_MIN_RADIUS_M).max(AIRNOTE_MAX_RADIUS_M).optional(),
  visibility: airNoteVisibilitySchema.optional(),
  expiresInDays: z.number().int().min(1).max(AIRNOTE_MAX_EXPIRY_DAYS).optional(),
});

export const airNoteCreateOutputSchema = z.object({
  note: airNoteDtoSchema,
});

export const airNoteEditInputSchema = z.object({
  airNoteId: z.string().uuid(),
  body: z.string().trim().min(1, "Write an AirNote before saving.").max(500),
  placeLabel: z.string().trim().max(80).nullable().optional(),
  visibility: airNoteVisibilitySchema.optional(),
  radiusM: z.number().int().min(AIRNOTE_MIN_RADIUS_M).max(AIRNOTE_MAX_RADIUS_M).optional(),
});

export const airNoteEditOutputSchema = z.object({
  note: airNoteDtoSchema,
});

export const airNoteRenewInputSchema = z.object({
  airNoteId: z.string().uuid(),
  expiresInDays: z.number().int().min(1).max(AIRNOTE_MAX_EXPIRY_DAYS).optional(),
});

export const airNoteRenewOutputSchema = z.object({
  note: airNoteDtoSchema,
});

export const airNoteDeleteInputSchema = z.object({
  airNoteId: z.string().uuid(),
});

export const airNoteDeleteOutputSchema = z.object({
  ok: z.literal(true),
  airNoteId: z.string().uuid(),
});

export const airNoteVoteInputSchema = z.object({
  airNoteId: z.string().uuid(),
  value: feedVoteValueSchema,
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(5000).optional(),
});

export const airNoteVoteOutputSchema = z.object({
  ok: z.literal(true),
  airNoteId: z.string().uuid(),
  upvotes: z.number().int(),
  downvotes: z.number().int(),
  score: z.number().int(),
  myVote: feedVoteValueSchema,
});

export const airNoteCommentsListInputSchema = z.object({
  airNoteId: z.string().uuid(),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(5000).optional(),
});

export const airNoteCommentsListOutputSchema = z.object({
  comments: z.array(airNoteCommentDtoSchema),
  canComment: z.boolean(),
  canModerate: z.boolean(),
});

export const airNoteCommentCreateInputSchema = z.object({
  airNoteId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a comment first.").max(300),
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().min(0).max(5000).optional(),
});

export const airNoteCommentCreateOutputSchema = z.object({
  comment: airNoteCommentDtoSchema,
  commentsCount: z.number().int(),
});

export const airNoteCommentEditInputSchema = z.object({
  commentId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a comment before saving.").max(300),
});

export const airNoteCommentEditOutputSchema = z.object({
  comment: airNoteCommentDtoSchema,
});

export const airNoteModerateInputSchema = z.object({
  action: airNoteModerationActionSchema,
  targetId: z.string().uuid(),
});

export const airNoteModerateOutputSchema = z.object({
  ok: z.literal(true),
  action: airNoteModerationActionSchema,
  targetId: z.string().uuid(),
});

export type AirNoteVisibilityDto = z.infer<typeof airNoteVisibilitySchema>;
export type AirNoteStatusDto = z.infer<typeof airNoteStatusSchema>;
export type AirNoteModerationActionDto = z.infer<typeof airNoteModerationActionSchema>;
export type AirNoteDto = z.infer<typeof airNoteDtoSchema>;
export type AirNoteCommentDto = z.infer<typeof airNoteCommentDtoSchema>;
export type AirNotesNearbyInput = z.infer<typeof airNotesNearbyInputSchema>;
export type AirNotesNearbyOutput = z.infer<typeof airNotesNearbyOutputSchema>;
export type AirNotesMineOutput = z.infer<typeof airNotesMineOutputSchema>;
export type AirNoteCreateInput = z.infer<typeof airNoteCreateInputSchema>;
export type AirNoteCreateOutput = z.infer<typeof airNoteCreateOutputSchema>;
export type AirNoteEditInput = z.infer<typeof airNoteEditInputSchema>;
export type AirNoteEditOutput = z.infer<typeof airNoteEditOutputSchema>;
export type AirNoteRenewInput = z.infer<typeof airNoteRenewInputSchema>;
export type AirNoteRenewOutput = z.infer<typeof airNoteRenewOutputSchema>;
export type AirNoteDeleteInput = z.infer<typeof airNoteDeleteInputSchema>;
export type AirNoteDeleteOutput = z.infer<typeof airNoteDeleteOutputSchema>;
export type AirNoteVoteInput = z.infer<typeof airNoteVoteInputSchema>;
export type AirNoteVoteOutput = z.infer<typeof airNoteVoteOutputSchema>;
export type AirNoteCommentsListInput = z.infer<typeof airNoteCommentsListInputSchema>;
export type AirNoteCommentsListOutput = z.infer<typeof airNoteCommentsListOutputSchema>;
export type AirNoteCommentCreateInput = z.infer<typeof airNoteCommentCreateInputSchema>;
export type AirNoteCommentCreateOutput = z.infer<typeof airNoteCommentCreateOutputSchema>;
export type AirNoteCommentEditInput = z.infer<typeof airNoteCommentEditInputSchema>;
export type AirNoteCommentEditOutput = z.infer<typeof airNoteCommentEditOutputSchema>;
export type AirNoteModerateInput = z.infer<typeof airNoteModerateInputSchema>;
export type AirNoteModerateOutput = z.infer<typeof airNoteModerateOutputSchema>;
