import { z } from "zod";
import { safeAnonTokenSchema } from "../common/schemas";

const BASE64URL_P256_COORD_RE = /^[A-Za-z0-9_-]{42,44}$/;

export const jwkSchema = z
  .object({
    kty: z.literal("EC"),
    crv: z.literal("P-256"),
    x: z.string().regex(BASE64URL_P256_COORD_RE, "Invalid ECDSA P-256 x coordinate"),
    y: z.string().regex(BASE64URL_P256_COORD_RE, "Invalid ECDSA P-256 y coordinate"),
    ext: z.boolean().optional(),
    key_ops: z.array(z.enum(["verify"])).max(4).optional(),
    alg: z.enum(["ES256"]).optional(),
    use: z.literal("sig").optional(),
  })
  .strict();

export const deviceRegisterInputSchema = z.object({
  publicKeyJwk: jwkSchema,
  platform: z.string().max(64).optional(),
  legacyAnonToken: safeAnonTokenSchema.optional(),
});

export const deviceRegisterOutputSchema = z.object({
  deviceId: z.string(),
  nonce: z.string(),
});

export const deviceChallengeInputSchema = z.object({
  deviceId: z.string().uuid(),
});

export const deviceChallengeOutputSchema = z.object({
  nonce: z.string().nullable(),
  unknown: z.boolean(),
});

export const deviceVerifyInputSchema = z.object({
  deviceId: z.string().uuid(),
  nonce: z.string().min(16).max(128),
  signature: z.string().min(16).max(512),
});

export const deviceVerifyOutputSchema = z.object({
  deviceId: z.string(),
  userId: z.string().nullable(),
});

export const deviceIdentityOutputSchema = z.object({
  deviceId: z.string().nullable(),
  userId: z.string().nullable(),
  hasSession: z.boolean(),
  requiresRotation: z.boolean(),
  deviceMismatch: z.boolean(),
});

export const deviceLogoutOutputSchema = z.object({
  ok: z.literal(true),
});

export const deviceDeleteInputSchema = z.object({
  confirm: z.literal("DELETE", {
    message: "Type DELETE to confirm deleting anonymous device data.",
  }),
  anonToken: safeAnonTokenSchema.optional(),
});

export const deviceDeleteOutputSchema = z.object({
  ok: z.literal(true),
  deletedChats: z.number(),
  deletedNotes: z.number(),
  deletedSpaces: z.number(),
});

export const accountDeleteInputSchema = z.object({
  confirm: z.literal("DELETE", {
    message: "Type DELETE to confirm account deletion.",
  }),
  anonToken: safeAnonTokenSchema.optional(),
});

export const accountDeleteOutputSchema = z.object({
  ok: z.literal(true),
  deletedChats: z.number(),
  deletedSpaces: z.number(),
  deletedNotes: z.number(),
  deletedDevices: z.number(),
});

export const deviceBindInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});

export const deviceBindOutputSchema = z.object({
  ok: z.literal(true),
  deviceId: z.string(),
  prunedDevices: z.number(),
  requiresRotation: z.boolean().optional(),
});

export type DeviceRegisterInput = z.infer<typeof deviceRegisterInputSchema>;
export type DeviceRegisterOutput = z.infer<typeof deviceRegisterOutputSchema>;
export type DeviceChallengeInput = z.infer<typeof deviceChallengeInputSchema>;
export type DeviceChallengeOutput = z.infer<typeof deviceChallengeOutputSchema>;
export type DeviceVerifyInput = z.infer<typeof deviceVerifyInputSchema>;
export type DeviceVerifyOutput = z.infer<typeof deviceVerifyOutputSchema>;
export type DeviceIdentityOutput = z.infer<typeof deviceIdentityOutputSchema>;
export type DeviceLogoutOutput = z.infer<typeof deviceLogoutOutputSchema>;
export type DeviceDeleteInput = z.infer<typeof deviceDeleteInputSchema>;
export type DeviceDeleteOutput = z.infer<typeof deviceDeleteOutputSchema>;
export type AccountDeleteInput = z.infer<typeof accountDeleteInputSchema>;
export type AccountDeleteOutput = z.infer<typeof accountDeleteOutputSchema>;
export type DeviceBindInput = z.infer<typeof deviceBindInputSchema>;
export type DeviceBindOutput = z.infer<typeof deviceBindOutputSchema>;
