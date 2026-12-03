import { z } from "zod";
import {
  avatarConfigSchema,
  avatarModeSchema,
  genderOptionSchema,
  safeAnonTokenSchema,
  safeShortIdSchema,
} from "../common/schemas";

export const contactMyCodeInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactMyCodeOutputSchema = z.object({
  shortId: z.string(),
});

export const contactResolveInputSchema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactResolveOutputSchema = z.object({
  kind: z.enum(["note", "contact"]),
  message: z.string().nullable(),
  label: z.string().nullable(),
  doodleHex: z.string().nullable(),
  expiresAt: z.string().nullable(),
  mine: z.boolean(),
  locationLocked: z.boolean(),
  radiusM: z.number().nullable(),
  locationLabel: z.string().nullable(),
  displayName: z.string().nullable(),
  shortId: z.string(),
  existingChatId: z.string().nullable(),
  requestPending: z.boolean(),
  claimLimitReached: z.boolean().optional(),
  locked: z.boolean().optional(),
  claimLimit: z.number().nullable().optional(),
  claimsUsed: z.number().nullable().optional(),
});

export const contactRequestInputSchema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactRequestOutputSchema = z.object({
  status: z.enum(["connected", "pending"]),
  chatId: z.string().nullable(),
});

export const contactRespondInputSchema = z.object({
  requestId: z.string().uuid(),
  accept: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactRespondOutputSchema = z.object({
  status: z.enum(["connected", "ignored"]),
  chatId: z.string().nullable(),
});

export const contactKeepInputSchema = z.object({
  chatId: z.string().uuid(),
  keep: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactKeepOutputSchema = z.object({
  my_keep: z.boolean(),
  their_keep: z.boolean(),
  kind: z.enum(["note", "contact"]),
});

export const contactListRequestsInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactRequestItemSchema = z.object({
  id: z.string(),
  created_at: z.string(),
  display_name: z.string().nullable(),
  age: z.number().nullable(),
  gender: genderOptionSchema.nullable(),
  avatar_mode: avatarModeSchema,
  photo_url: z.string().nullable(),
  avatar_config: avatarConfigSchema.nullable(),
  avatar_seed: z.string(),
  anonymity: z.number(),
  note: z.string().nullable(),
  space_name: z.string().nullable(),
  kind: z.enum(["dm", "contact"]),
});
export const contactListRequestsOutputSchema = z.object({
  requests: z.array(contactRequestItemSchema),
});

export const contactRemoveInputSchema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});
export const contactRemoveOutputSchema = z.object({
  ok: z.literal(true),
});

export type ContactMyCodeInput = z.infer<typeof contactMyCodeInputSchema>;
export type ContactMyCodeOutput = z.infer<typeof contactMyCodeOutputSchema>;
export type ContactResolveInput = z.infer<typeof contactResolveInputSchema>;
export type ContactResolveOutput = z.infer<typeof contactResolveOutputSchema>;
export type ContactRequestInput = z.infer<typeof contactRequestInputSchema>;
export type ContactRequestOutput = z.infer<typeof contactRequestOutputSchema>;
export type ContactRespondInput = z.infer<typeof contactRespondInputSchema>;
export type ContactRespondOutput = z.infer<typeof contactRespondOutputSchema>;
export type ContactKeepInput = z.infer<typeof contactKeepInputSchema>;
export type ContactKeepOutput = z.infer<typeof contactKeepOutputSchema>;
export type ContactListRequestsInput = z.infer<typeof contactListRequestsInputSchema>;
export type ContactRequestItemDto = z.infer<typeof contactRequestItemSchema>;
export type ContactListRequestsOutput = z.infer<typeof contactListRequestsOutputSchema>;
export type ContactRemoveInput = z.infer<typeof contactRemoveInputSchema>;
export type ContactRemoveOutput = z.infer<typeof contactRemoveOutputSchema>;
