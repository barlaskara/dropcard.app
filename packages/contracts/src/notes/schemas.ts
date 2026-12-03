import { z } from "zod";
import {
  hexBitmapSchema,
  safeAnonTokenSchema,
  safeShortIdSchema,
} from "../common/schemas";

/**
 * Normalizes legacy DB note labels created before "Spark" copy was renamed to "Note".
 */
export function normalizeNoteLabel(label: string | null | undefined): string | null {
  if (!label) return null;
  return label
    .replace(/^(?:Spark|Note) Slip\b/i, "DropCode")
    .replace(/^Spark\s*#/i, "Note #")
    .replace(/^Matched Spark$/i, "Matched Note")
    .replace(/^Pending Spark$/i, "Pending Note")
    .replace(/^DropNote Spark$/i, "DropNote Note");
}

export const noteCreateInputSchema = z.object({
  message: z.string().trim().min(1).max(280),
  claimLimit: z.number().int().min(1).max(50),
  anonToken: safeAnonTokenSchema.optional(),
  label: z.string().trim().min(1).max(64).optional(),
  doodleHex: hexBitmapSchema.optional(),
  doodleVariantsHex: z.array(hexBitmapSchema).max(5).optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  radiusM: z.number().int().min(25).max(10000).nullable().optional(),
  locationLabel: z.string().trim().max(80).nullable().optional(),
});

export const noteCreateOutputSchema = z.object({
  id: z.string(),
  short_id: z.string(),
  label: z.string().nullable(),
  message: z.string().nullable(),
  claim_limit: z.number(),
  claims_used: z.number().nullable(),
  locked: z.boolean(),
  expires_at: z.string(),
  doodle_hex: z.string().nullable(),
  doodle_variants_hex: z.array(z.string()).nullable(),
  lat: z.number().nullable(),
  lng: z.number().nullable(),
  radius_m: z.number().nullable(),
  location_label: z.string().nullable(),
  chatId: z.string().nullable(),
});

export const noteMatchInputSchema = z.object({
  queryHex: hexBitmapSchema,
  orientationUncertain: z.boolean().optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const noteMatchOutputSchema = z.discriminatedUnion("status", [
  z.object({
    matched: z.literal(false),
    status: z.enum(["no_match", "ambiguous"]),
  }),
  z.object({
    matched: z.literal(true),
    status: z.literal("location_required"),
    title: z.string(),
    score: z.number(),
    rotation: z.number(),
    radiusM: z.number(),
    locationLabel: z.string().nullable(),
  }),
  z.object({
    matched: z.literal(true),
    status: z.literal("out_of_range"),
    title: z.string(),
    score: z.number(),
    rotation: z.number(),
    radiusM: z.number(),
    distanceM: z.number(),
    locationLabel: z.string().nullable(),
  }),
  z.object({
    matched: z.literal(true),
    status: z.literal("already_claimed"),
    score: z.number(),
    rotation: z.number(),
    claimLimit: z.number(),
    claimsUsed: z.number(),
  }),
  z.object({
    matched: z.literal(true),
    status: z.literal("unlocked"),
    shortId: z.string(),
    title: z.string(),
    message: z.string().nullable(),
    score: z.number(),
    rotation: z.number(),
    radiusM: z.number().nullable(),
    distanceM: z.number().nullable(),
    locationLabel: z.string().nullable(),
    existingChatId: z.string().nullable().optional(),
    mine: z.boolean().optional(),
    claimLimitReached: z.boolean().optional(),
    claimLimit: z.number().optional(),
    claimsUsed: z.number().optional(),
  }),
]);

export const noteClaimInputSchema = z.object({
  shortId: safeShortIdSchema,
  anonToken: safeAnonTokenSchema.optional(),
  lat: z.number().min(-90).max(90).nullable().optional(),
  lng: z.number().min(-180).max(180).nullable().optional(),
});

export const noteClaimOutputSchema = z.object({
  chatId: z.string(),
  role: z.enum(["a", "b"]),
});

export const noteUpdateInputSchema = z
  .object({
    shortId: safeShortIdSchema.optional(),
    chatId: z.string().uuid().optional(),
    message: z
      .string()
      .trim()
      .min(1, "Secret note cannot be empty.")
      .max(280, "Secret note is too long (max 280 characters)."),
    anonToken: safeAnonTokenSchema.optional(),
  })
  .refine((val) => Boolean(val.shortId || val.chatId), {
    message: "Must provide shortId or chatId.",
  });

export const noteUpdateOutputSchema = z.object({
  success: z.literal(true),
  message: z.string(),
  shortId: z.string(),
});

export type NoteCreateInput = z.infer<typeof noteCreateInputSchema>;
export type NoteCreateOutput = z.infer<typeof noteCreateOutputSchema>;
export type NoteMatchInput = z.infer<typeof noteMatchInputSchema>;
export type NoteMatchOutput = z.infer<typeof noteMatchOutputSchema>;
export type NoteClaimInput = z.infer<typeof noteClaimInputSchema>;
export type NoteClaimOutput = z.infer<typeof noteClaimOutputSchema>;
export type NoteUpdateInput = z.infer<typeof noteUpdateInputSchema>;
export type NoteUpdateOutput = z.infer<typeof noteUpdateOutputSchema>;
