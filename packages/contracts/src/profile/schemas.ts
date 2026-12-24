import { z } from "zod";
import {
  avatarConfigSchema,
  avatarModeSchema,
  genderOptionSchema,
  radarBalanceSchema,
  safeAnonTokenSchema,
  safeHttpUrlSchema,
} from "../common/schemas";

export const profileLocationSchema = z.object({
  lat: z.number(),
  lng: z.number(),
  label: z.string(),
});

export const profileFiltersSchema = z.object({
  genders: z.array(genderOptionSchema),
  minAge: z.number(),
  maxAge: z.number(),
});

export const profileGetOutputSchema = z.object({
  id: z.string(),
  first_name: z.string().nullable(),
  age: z.number().nullable(),
  photo_url: z.string().nullable(),
  gender: genderOptionSchema.nullable(),
  bio: z.string().nullable(),
  cartoon_url: z.string().nullable(),
  interests: z.array(z.string()),
  avatar_mode: avatarModeSchema,
  avatar_config: avatarConfigSchema.nullable(),
  anonymity: z.number(),
  balance: radarBalanceSchema,
  location: profileLocationSchema.nullable(),
  radiusKm: z.number(),
  joinedSpaceIds: z.array(z.string()),
  activeSpaceIds: z.array(z.string()),
  filters: profileFiltersSchema,
  email_reminders_enabled: z.boolean().optional(),
});

const relativeAvatarPathRe =
  /^\/api\/profile\/avatar\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}\/avatar-\d+\.(jpg|png|webp)$/i;

export const safeAvatarUrlSchema = z
  .string()
  .trim()
  .refine(
    (value) => relativeAvatarPathRe.test(value) || safeHttpUrlSchema.safeParse(value).success,
    "Must be a valid HTTP(S) URL or DropNote avatar path.",
  );

export const profileUpdateInputSchema = z.object({
  firstName: z.string().trim().max(40).nullable().optional(),
  age: z.number().int().min(18).max(120).nullable().optional(),
  photoUrl: safeAvatarUrlSchema.nullable().optional(),
  gender: genderOptionSchema.nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarMode: avatarModeSchema.optional(),
  interests: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  avatarConfig: avatarConfigSchema.nullable().optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  anonToken: safeAnonTokenSchema.optional(),
  emailRemindersEnabled: z.boolean().optional(),
});

export const profileUpdateOutputSchema = z.object({
  ok: z.literal(true),
});

export const profileAvatarUploadOutputSchema = z.object({
  remoteUrl: safeAvatarUrlSchema,
});

export type ProfileLocationDto = z.infer<typeof profileLocationSchema>;
export type ProfileFiltersDto = z.infer<typeof profileFiltersSchema>;
export type ProfileGetOutput = z.infer<typeof profileGetOutputSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateInputSchema>;
export type ProfileUpdateOutput = z.infer<typeof profileUpdateOutputSchema>;
export type ProfileAvatarUploadOutput = z.infer<typeof profileAvatarUploadOutputSchema>;
