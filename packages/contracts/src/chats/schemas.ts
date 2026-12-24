import { z } from "zod";
import { safeAnonTokenSchema } from "../common/schemas";

export const chatMessageSchema = z.object({
  id: z.string(),
  sender_slot: z.string(),
  body: z.string(),
  created_at: z.string(),
  edited_at: z.string().nullable().optional(),
  deleted_at: z.string().nullable().optional(),
  updated_at: z.string().optional(),
});

export const chatSummarySchema = z.object({
  id: z.string(),
  kind: z.enum(["note", "contact"]),
  waiting_for_join: z.boolean(),
  my_keep: z.boolean(),
  their_keep: z.boolean(),
  last_activity_at: z.string(),
  expires_at: z.string().nullable(),
  bound: z.boolean(),
  opener: z.string().nullable(),
  short_id: z.string().nullable(),
  label: z.string().nullable(),
  doodle_hex: z.string().nullable(),
  radius_m: z.number().nullable(),
  location_label: z.string().nullable(),
  claim_limit: z.number().nullable(),
  claims_used: z.number().nullable(),
  role: z.enum(["a", "b"]),
  message_count: z.number(),
  last_body: z.string().nullable(),
  last_at: z.string(),
  last_from_me: z.boolean(),
  incoming_ats: z.array(z.string()),
  peer_name: z.string().nullable(),
  frozen: z.boolean(),
  peer_left: z.boolean(),
  peer_deleted: z.boolean().optional(),
  custom_title: z.string().nullable(),
  archived: z.boolean(),
  auto_archived: z.boolean(),
  archived_at: z.string().nullable(),
  auto_delete_at: z.string().nullable(),
  my_last_read_at: z.string().nullable().optional(),
});

export const chatListInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
  fingerprint: z.string().min(1).max(128).optional(),
});

export const chatListOutputSchema = z.object({
  chats: z.array(chatSummarySchema),
  fingerprint: z.string(),
  unchanged: z.boolean().optional(),
});

export const chatGetInputSchema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
  limit: z.number().int().min(1).max(200).optional(),
  before: z.string().datetime({ offset: true }).optional(),
});

export const chatDetailSchema = z.object({
  id: z.string(),
  expires_at: z.string().nullable(),
  bound: z.boolean(),
  waiting_for_join: z.boolean(),
  opener_message: z.string().nullable(),
  short_id: z.string().nullable(),
  label: z.string().nullable(),
  doodle_hex: z.string().nullable(),
  radius_m: z.number().nullable(),
  location_label: z.string().nullable(),
  claim_limit: z.number().nullable().optional(),
  claims_used: z.number().nullable().optional(),
  kind: z.enum(["note", "contact"]),
  my_keep: z.boolean(),
  their_keep: z.boolean(),
  last_activity_at: z.string(),
  peer_name: z.string().nullable().optional(),
  frozen: z.boolean(),
  peer_left: z.boolean(),
  peer_deleted: z.boolean().optional(),
  custom_title: z.string().nullable(),
  archived: z.boolean(),
  auto_archived: z.boolean(),
  archived_at: z.string().nullable(),
  auto_delete_at: z.string().nullable(),
  anon_replies_used: z.number(),
  anon_replies_limit: z.number().nullable(),
});

export const chatGetOutputSchema = z.object({
  chat: chatDetailSchema,
  role: z.enum(["a", "b"]),
  messages: z.array(chatMessageSchema),
  hasMore: z.boolean(),
  paywall: z.boolean(),
  suggestSync: z.boolean().optional(),
});

export const chatSendInputSchema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
  body: z.string().trim().min(1).max(500),
});

export const chatSendOutputSchema = z.object({
  ok: z.literal(true),
  paywall: z.literal(false),
  message: chatMessageSchema,
});

export const chatPollInputSchema = z.object({
  chatId: z.string().uuid(),
  since: z.string().datetime({ offset: true }).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatPollStateSchema = z.object({
  expires_at: z.string().nullable(),
  bound: z.boolean(),
  waiting_for_join: z.boolean(),
  kind: z.enum(["note", "contact"]),
  my_keep: z.boolean(),
  their_keep: z.boolean(),
  last_activity_at: z.string(),
  frozen: z.boolean(),
  peer_left: z.boolean(),
  peer_deleted: z.boolean().optional(),
  custom_title: z.string().nullable(),
  archived: z.boolean(),
  auto_archived: z.boolean(),
  archived_at: z.string().nullable(),
  auto_delete_at: z.string().nullable(),
  anon_replies_used: z.number(),
  anon_replies_limit: z.number().nullable(),
});

export const chatPollOutputSchema = z.object({
  chat: chatPollStateSchema,
  role: z.enum(["a", "b"]),
  messages: z.array(chatMessageSchema),
});

export const chatRenameInputSchema = z.object({
  chatId: z.string().uuid(),
  title: z.string().max(60).nullable(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatRenameOutputSchema = z.object({
  ok: z.literal(true),
  custom_title: z.string().nullable(),
});

export const chatEditMessageInputSchema = z.object({
  chatId: z.string().uuid(),
  messageId: z.string().uuid(),
  body: z.string().trim().min(1).max(500),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatEditMessageOutputSchema = z.object({
  ok: z.literal(true),
  message: chatMessageSchema,
});

export const chatDeleteMessageInputSchema = z.object({
  chatId: z.string().uuid(),
  messageId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatDeleteMessageOutputSchema = z.object({
  ok: z.literal(true),
  message: chatMessageSchema,
});

export const chatArchiveInputSchema = z.object({
  chatIds: z.array(z.string().uuid()).min(1).max(100),
  archived: z.boolean(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatArchiveOutputSchema = z.object({
  ok: z.literal(true),
  updatedIds: z.array(z.string()),
  archived: z.boolean(),
});

export const chatBatchLeaveInputSchema = z.object({
  chatIds: z.array(z.string().uuid()).min(1).max(100),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatBatchLeaveOutputSchema = z.object({
  ok: z.literal(true),
  removedIds: z.array(z.string()),
});

export const chatMarkReadInputSchema = z.object({
  chatId: z.string().uuid(),
  readAt: z.string().datetime({ offset: true }).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatMarkReadOutputSchema = z.object({
  ok: z.literal(true),
  lastReadAt: z.string(),
});

export type ChatMessageDto = z.infer<typeof chatMessageSchema>;
export type ChatSummaryDto = z.infer<typeof chatSummarySchema>;
export type ChatListInput = z.infer<typeof chatListInputSchema>;
export type ChatListOutput = z.infer<typeof chatListOutputSchema>;
export type ChatGetInput = z.infer<typeof chatGetInputSchema>;
export type ChatDetailDto = z.infer<typeof chatDetailSchema>;
export type ChatGetOutput = z.infer<typeof chatGetOutputSchema>;
export type ChatSendInput = z.infer<typeof chatSendInputSchema>;
export type ChatSendOutput = z.infer<typeof chatSendOutputSchema>;
export type ChatPollInput = z.infer<typeof chatPollInputSchema>;
export type ChatPollStateDto = z.infer<typeof chatPollStateSchema>;
export type ChatPollOutput = z.infer<typeof chatPollOutputSchema>;
export type ChatRenameInput = z.infer<typeof chatRenameInputSchema>;
export type ChatRenameOutput = z.infer<typeof chatRenameOutputSchema>;
export type ChatEditMessageInput = z.infer<typeof chatEditMessageInputSchema>;
export type ChatEditMessageOutput = z.infer<typeof chatEditMessageOutputSchema>;
export type ChatDeleteMessageInput = z.infer<typeof chatDeleteMessageInputSchema>;
export type ChatDeleteMessageOutput = z.infer<typeof chatDeleteMessageOutputSchema>;
export type ChatArchiveInput = z.infer<typeof chatArchiveInputSchema>;
export type ChatArchiveOutput = z.infer<typeof chatArchiveOutputSchema>;
export type ChatBatchLeaveInput = z.infer<typeof chatBatchLeaveInputSchema>;
export type ChatBatchLeaveOutput = z.infer<typeof chatBatchLeaveOutputSchema>;
export type ChatMarkReadInput = z.infer<typeof chatMarkReadInputSchema>;
export type ChatMarkReadOutput = z.infer<typeof chatMarkReadOutputSchema>;
