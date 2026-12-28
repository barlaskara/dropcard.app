import { z } from "zod";

export const authUserRoleSchema = z.enum(["user", "admin"]);

export const authSessionUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string().email(),
  role: authUserRoleSchema,
  hasPasskey: z.boolean(),
  passkeyCount: z.number().int().min(0),
  radarEnabled: z.boolean(),
});

export const authFeatureFlagsSchema = z.object({
  radarSpaces: z.boolean(),
  hostMode: z.boolean(),
});

export const authSessionOutputSchema = z.object({
  authenticated: z.boolean(),
  user: authSessionUserSchema.nullable(),
  features: authFeatureFlagsSchema,
});

export const PASSKEY_NAME_MAX_LENGTH = 80;

export const authPasskeySummarySchema = z.object({
  id: z.string(),
  name: z.string().nullable(),
  deviceType: z.string(),
  backedUp: z.boolean(),
  createdAt: z.string().nullable(),
  aaguid: z.string().nullable().optional(),
});

export const authPasskeyListOutputSchema = z.object({
  passkeys: z.array(authPasskeySummarySchema),
});

export const authConfigOutputSchema = z.object({
  captchaEnabled: z.boolean(),
  captchaProvider: z.enum(["turnstile", "hcaptcha"]).nullable(),
  captchaSiteKey: z.string().nullable(),
});

export type AuthUserRole = z.infer<typeof authUserRoleSchema>;
export type AuthSessionUserDto = z.infer<typeof authSessionUserSchema>;
export type AuthFeatureFlagsDto = z.infer<typeof authFeatureFlagsSchema>;
export type AuthSessionOutput = z.infer<typeof authSessionOutputSchema>;
export type AuthPasskeySummaryDto = z.infer<typeof authPasskeySummarySchema>;
export type AuthPasskeyListOutput = z.infer<typeof authPasskeyListOutputSchema>;
export type AuthConfigOutput = z.infer<typeof authConfigOutputSchema>;
