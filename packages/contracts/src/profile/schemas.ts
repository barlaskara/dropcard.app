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
});

export const profileUpdateInputSchema = z.object({
  firstName: z.string().trim().max(40).nullable().optional(),
  age: z.number().int().min(18).max(120).nullable().optional(),
  photoUrl: safeHttpUrlSchema.nullable().optional(),
  gender: genderOptionSchema.nullable().optional(),
  bio: z.string().trim().max(300).nullable().optional(),
  avatarMode: avatarModeSchema.optional(),
  interests: z.array(z.string().trim().min(1).max(24)).max(8).optional(),
  avatarConfig: avatarConfigSchema.nullable().optional(),
  anonymity: z.number().min(0).max(1).optional(),
  avatarSeed: z.string().max(64).optional(),
  anonToken: safeAnonTokenSchema.optional(),
});

export const profileUpdateOutputSchema = z.object({
  ok: z.literal(true),
});

export const profileAvatarUploadOutputSchema = z.object({
  remoteUrl: z.string().url(),
});

export type ProfileLocationDto = z.infer<typeof profileLocationSchema>;
export type ProfileFiltersDto = z.infer<typeof profileFiltersSchema>;
export type ProfileGetOutput = z.infer<typeof profileGetOutputSchema>;
export type ProfileUpdateInput = z.infer<typeof profileUpdateInputSchema>;
export type ProfileUpdateOutput = z.infer<typeof profileUpdateOutputSchema>;
export type ProfileAvatarUploadOutput = z.infer<typeof profileAvatarUploadOutputSchema>;
