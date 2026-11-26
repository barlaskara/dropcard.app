import { z } from "zod";
import { safeAnonTokenSchema, safeHttpsUrlSchema } from "../common/schemas";

export const healthOutputSchema = z.object({
  ok: z.boolean(),
  timestamp: z.string().optional(),
});

export const pushPublicKeyOutputSchema = z.object({
  publicKey: z.string(),
});

export const pushSubscribeInputSchema = z.object({
  endpoint: safeHttpsUrlSchema,
  p256dh: z.string().min(8).max(512),
  auth: z.string().min(4).max(256),
  anonToken: safeAnonTokenSchema.optional(),
});

export const pushSubscribeOutputSchema = z.object({
  ok: z.literal(true),
});

export const pushUnsubscribeInputSchema = z.object({
  endpoint: safeHttpsUrlSchema,
  anonToken: safeAnonTokenSchema.optional(),
});

export const pushUnsubscribeOutputSchema = z.object({
  ok: z.literal(true),
});

export const pushTestInputSchema = z.object({
  anonToken: safeAnonTokenSchema.optional(),
});

export const pushTestOutputSchema = z.object({
  sent: z.number(),
});

export type HealthOutput = z.infer<typeof healthOutputSchema>;
export type PushPublicKeyOutput = z.infer<typeof pushPublicKeyOutputSchema>;
export type PushSubscribeInput = z.infer<typeof pushSubscribeInputSchema>;
export type PushSubscribeOutput = z.infer<typeof pushSubscribeOutputSchema>;
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeInputSchema>;
export type PushUnsubscribeOutput = z.infer<typeof pushUnsubscribeOutputSchema>;
export type PushTestInput = z.infer<typeof pushTestInputSchema>;
export type PushTestOutput = z.infer<typeof pushTestOutputSchema>;
