import { z } from "zod";
import { safeAnonTokenSchema } from "../common/schemas";

export const reportReasonSchema = z.enum([
  "harassment",
  "sexual-content",
  "spam",
  "impersonation",
  "other",
]);

export const safetyTargetKindSchema = z.enum(["chat", "peer", "note"]);

export const safetyBlockInputSchema = z.object({
  targetKind: safetyTargetKindSchema,
  targetId: z.string().min(1).max(128),
  reason: z.string().trim().max(240).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const safetyBlockOutputSchema = z.object({
  ok: z.literal(true),
  blockId: z.string().uuid(),
});

export const safetyUnblockInputSchema = z.object({
  blockId: z.string().uuid(),
});

export const safetyUnblockOutputSchema = z.object({
  ok: z.literal(true),
});

export const userBlockSummarySchema = z.object({
  id: z.string().uuid(),
  source_kind: safetyTargetKindSchema,
  target_label: z.string(),
  reason: z.string().nullable(),
  created_at: z.string(),
});

export const safetyBlocksListOutputSchema = z.object({
  blocks: z.array(userBlockSummarySchema),
});

export const safetyReportInputSchema = z.object({
  targetKind: safetyTargetKindSchema,
  targetId: z.string().min(1).max(128),
  reason: reportReasonSchema,
  note: z.string().trim().max(500).optional(),
  alsoBlock: z.boolean().optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const safetyReportOutputSchema = z.object({
  ok: z.literal(true),
  reportId: z.string().uuid(),
  blocked: z.boolean(),
});

export const chatLeaveInputSchema = z.object({
  chatId: z.string().uuid(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const chatLeaveOutputSchema = z.object({
  ok: z.literal(true),
});

export type ReportReasonInput = z.infer<typeof reportReasonSchema>;
export type SafetyTargetKind = z.infer<typeof safetyTargetKindSchema>;
export type SafetyBlockInput = z.infer<typeof safetyBlockInputSchema>;
export type SafetyBlockOutput = z.infer<typeof safetyBlockOutputSchema>;
export type SafetyUnblockInput = z.infer<typeof safetyUnblockInputSchema>;
export type SafetyUnblockOutput = z.infer<typeof safetyUnblockOutputSchema>;
export type UserBlockSummaryDto = z.infer<typeof userBlockSummarySchema>;
export type SafetyBlocksListOutput = z.infer<typeof safetyBlocksListOutputSchema>;
export type SafetyReportInput = z.infer<typeof safetyReportInputSchema>;
export type SafetyReportOutput = z.infer<typeof safetyReportOutputSchema>;
export type ChatLeaveInput = z.infer<typeof chatLeaveInputSchema>;
export type ChatLeaveOutput = z.infer<typeof chatLeaveOutputSchema>;
