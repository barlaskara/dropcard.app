import { z } from "zod";
import { avatarConfigSchema, safeSpaceSlugSchema } from "../common/schemas";

export const feedVoteValueSchema = z.union([z.literal(-1), z.literal(0), z.literal(1)]);

export const spacePostStatusSchema = z.enum(["approved", "pending", "hidden", "removed"]);
export const spaceCommentStatusSchema = z.enum(["approved", "hidden", "removed"]);

export const spaceFeedModerationActionSchema = z.enum([
  "approve_post",
  "pin_post",
  "unpin_post",
  "hide_post",
  "delete_post",
  "hide_comment",
  "delete_comment",
  "mute_author",
  "kick_author",
]);

export const spaceFeedPostDtoSchema = z.object({
  id: z.string().uuid(),
  spaceId: z.string().uuid(),
  shortId: z.string(),
  authorDisplayHint: z.string(),
  authorAvatarSeed: z.string(),
  authorAvatarConfig: avatarConfigSchema.nullable(),
  isMine: z.boolean(),
  isHost: z.boolean(),
  body: z.string(),
  locationLabel: z.string().nullable().optional(),
  distanceKm: z.number().nullable().optional(),
  status: spacePostStatusSchema,
  pinned: z.boolean(),
  upvotes: z.number().int(),
  downvotes: z.number().int(),
  score: z.number().int(),
  myVote: feedVoteValueSchema,
  commentsCount: z.number().int(),
  expiresAt: z.number(),
  editedAt: z.number().nullable().optional(),
  createdAt: z.number(),
});

export const spaceFeedCommentDtoSchema = z.object({
  id: z.string().uuid(),
  postId: z.string().uuid(),
  authorDisplayHint: z.string(),
  authorAvatarSeed: z.string(),
  authorAvatarConfig: avatarConfigSchema.nullable(),
  isMine: z.boolean(),
  isHost: z.boolean(),
  body: z.string(),
  status: spaceCommentStatusSchema,
  editedAt: z.number().nullable().optional(),
  createdAt: z.number(),
});

export const spaceFeedListInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  sort: z.enum(["recent", "top"]).optional(),
  includePending: z.boolean().optional(),
  limit: z.number().int().min(1).max(100).optional(),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  radiusKm: z.number().min(1).max(50).optional(),
});

export const spaceFeedListOutputSchema = z.object({
  posts: z.array(spaceFeedPostDtoSchema),
  canPost: z.boolean(),
  canModerate: z.boolean(),
  feedPaused: z.boolean(),
  requirePreapproval: z.boolean(),
  checkinStatus: z.enum(["active", "paused_away", "not_checked_in", "moderator"]),
});

export const spacePostCreateInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  body: z.string().trim().min(1, "Write a note before posting.").max(500),
  lat: z.number().min(-90).max(90).optional(),
  lng: z.number().min(-180).max(180).optional(),
  locationLabel: z.string().trim().max(80).nullable().optional(),
});

export const spacePostCreateOutputSchema = z.object({
  post: spaceFeedPostDtoSchema,
});

export const spacePostEditInputSchema = z.object({
  postId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a note before saving.").max(500),
});

export const spacePostEditOutputSchema = z.object({
  post: spaceFeedPostDtoSchema,
});

export const spacePostVoteInputSchema = z.object({
  postId: z.string().uuid(),
  value: feedVoteValueSchema,
});

export const spacePostVoteOutputSchema = z.object({
  ok: z.literal(true),
  postId: z.string().uuid(),
  upvotes: z.number().int(),
  downvotes: z.number().int(),
  score: z.number().int(),
  myVote: feedVoteValueSchema,
});

export const spaceCommentsListInputSchema = z.object({
  postId: z.string().uuid(),
});

export const spaceCommentsListOutputSchema = z.object({
  comments: z.array(spaceFeedCommentDtoSchema),
});

export const spaceCommentCreateInputSchema = z.object({
  postId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a comment first.").max(300),
});

export const spaceCommentCreateOutputSchema = z.object({
  comment: spaceFeedCommentDtoSchema,
  commentsCount: z.number().int(),
});

export const spaceCommentEditInputSchema = z.object({
  commentId: z.string().uuid(),
  body: z.string().trim().min(1, "Write a comment before saving.").max(300),
});

export const spaceCommentEditOutputSchema = z.object({
  comment: spaceFeedCommentDtoSchema,
});

export const spaceFeedModerateInputSchema = z.object({
  shortId: safeSpaceSlugSchema,
  action: spaceFeedModerationActionSchema,
  targetId: z.string().uuid(),
  reason: z.string().trim().max(200).optional(),
  muteMinutes: z.number().int().min(5).max(10080).optional(),
});

export const spaceFeedModerateOutputSchema = z.object({
  ok: z.literal(true),
  action: spaceFeedModerationActionSchema,
  targetId: z.string().uuid(),
});

export type FeedVoteValueDto = z.infer<typeof feedVoteValueSchema>;
export type SpacePostStatusDto = z.infer<typeof spacePostStatusSchema>;
export type SpaceCommentStatusDto = z.infer<typeof spaceCommentStatusSchema>;
export type SpaceFeedModerationActionDto = z.infer<typeof spaceFeedModerationActionSchema>;
export type SpaceFeedPostDto = z.infer<typeof spaceFeedPostDtoSchema>;
export type SpaceFeedCommentDto = z.infer<typeof spaceFeedCommentDtoSchema>;
export type SpaceFeedListInput = z.infer<typeof spaceFeedListInputSchema>;
export type SpaceFeedListOutput = z.infer<typeof spaceFeedListOutputSchema>;
export type SpacePostCreateInput = z.infer<typeof spacePostCreateInputSchema>;
export type SpacePostCreateOutput = z.infer<typeof spacePostCreateOutputSchema>;
export type SpacePostEditInput = z.infer<typeof spacePostEditInputSchema>;
export type SpacePostEditOutput = z.infer<typeof spacePostEditOutputSchema>;
export type SpacePostVoteInput = z.infer<typeof spacePostVoteInputSchema>;
export type SpacePostVoteOutput = z.infer<typeof spacePostVoteOutputSchema>;
export type SpaceCommentsListInput = z.infer<typeof spaceCommentsListInputSchema>;
export type SpaceCommentsListOutput = z.infer<typeof spaceCommentsListOutputSchema>;
export type SpaceCommentCreateInput = z.infer<typeof spaceCommentCreateInputSchema>;
export type SpaceCommentCreateOutput = z.infer<typeof spaceCommentCreateOutputSchema>;
export type SpaceCommentEditInput = z.infer<typeof spaceCommentEditInputSchema>;
export type SpaceCommentEditOutput = z.infer<typeof spaceCommentEditOutputSchema>;
export type SpaceFeedModerateInput = z.infer<typeof spaceFeedModerateInputSchema>;
export type SpaceFeedModerateOutput = z.infer<typeof spaceFeedModerateOutputSchema>;
