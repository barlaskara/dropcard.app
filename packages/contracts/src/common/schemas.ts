import { z } from "zod";

/**
 * Strict reusable validation schemas that prevent SQL filter/wildcard injection,
 * SQL wildcard (`%` / `_`) abuse, and unsafe URL schemes (`javascript:`, `data:`).
 */
export const safeAnonTokenSchema = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, "Invalid session token format.")
  .refine(
    (val) => !val.startsWith("device:") && !val.startsWith("user:"),
    "Reserved session token prefix.",
  );

export const safeShortIdSchema = z
  .string()
  .trim()
  .min(3)
  .max(16)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid code format.");

export const safeSpaceSlugSchema = z
  .string()
  .trim()
  .min(2)
  .max(40)
  .regex(/^[a-zA-Z0-9_-]+$/, "Invalid space code format.");

export const safeHttpUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((val) => {
    try {
      const protocol = new URL(val).protocol;
      return protocol === "https:" || protocol === "http:";
    } catch {
      return false;
    }
  }, "URL must use http or https.");

export const safeHttpsUrlSchema = z
  .string()
  .url()
  .max(2048)
  .refine((val) => {
    try {
      return new URL(val).protocol === "https:";
    } catch {
      return false;
    }
  }, "Endpoint must use https.");

export const hexBitmapSchema = z
  .string()
  .regex(/^[0-9a-fA-F]+$/, "Invalid bitmap hex encoding")
  .refine(
    (s) => s.length === 1024 || s.length === 4096,
    "Bitmap must be a packed 64x64 (1024 hex chars) or 128x128 (4096 hex chars) DrawCode",
  );

export const geoCoordsSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracyM: z.number().finite().nullable().optional(),
});

export type GeoCoordsDto = z.infer<typeof geoCoordsSchema>;

export const avatarConfigSchema = z
  .object({
    backIndex: z.number().int().min(0).max(20).optional(),
    skinIndex: z.number().int().min(0).max(20).optional(),
    hairIndex: z.number().int().min(0).max(20).optional(),
    hairStyle: z.number().int().min(0).max(10).optional(),
    eyes: z.number().int().min(0).max(10).optional(),
    mouth: z.number().int().min(0).max(10).optional(),
    accessory: z.number().int().min(0).max(10).optional(),
  })
  .strict();

export const genderOptionSchema = z.enum(["woman", "man", "nonbinary", "other"]);
export const avatarModeSchema = z.enum(["photo", "cartoon"]);

export const radarBalanceSchema = z.object({
  waveRemaining: z.number(),
  waveTotal: z.number(),
  nextWaveRefundAt: z.number().nullable(),
  dmRemaining: z.number(),
  dmTotal: z.number(),
  nextDmRefundAt: z.number().nullable(),
  activeMatchCount: z.number().optional(),
});

export type AvatarConfigDto = z.infer<typeof avatarConfigSchema>;
export type GenderOptionDto = z.infer<typeof genderOptionSchema>;
export type AvatarModeDto = z.infer<typeof avatarModeSchema>;
export type RadarBalanceDto = z.infer<typeof radarBalanceSchema>;
