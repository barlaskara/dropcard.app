import { z } from "zod";
import { safeAnonTokenSchema } from "../common/schemas";

const ALLOWED_PUSH_HOST_EXACT = new Set([
  "fcm.googleapis.com",
  "android.googleapis.com",
  "web.push.apple.com",
  "updates.push.services.mozilla.com",
]);

const ALLOWED_PUSH_HOST_SUFFIXES = [
  ".push.apple.com",
  ".push.services.mozilla.com",
  ".notify.windows.com",
] as const;

export function isAllowedPushEndpoint(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== "https:") return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== "443") return false;
    const host = parsed.hostname.toLowerCase();
    if (ALLOWED_PUSH_HOST_EXACT.has(host)) return true;
    return ALLOWED_PUSH_HOST_SUFFIXES.some((suffix) => host.endsWith(suffix) && host.length > suffix.length);
  } catch {
    return false;
  }
}

export function decodedBase64UrlLength(value: string): number | null {
  if (!value || !/^[A-Za-z0-9+/_-]+={0,2}$/.test(value)) return null;
  const unpadded = value.replace(/=+$/, "");
  if (unpadded.length % 4 === 1) return null;
  return Math.floor((unpadded.length * 3) / 4);
}

export const pushEndpointSchema = z
  .string()
  .trim()
  .min(16)
  .max(2048)
  .url()
  .refine(isAllowedPushEndpoint, {
    message: "Push endpoint must be a supported HTTPS push service URL.",
  });

export const pushP256dhSchema = z
  .string()
  .trim()
  .min(86)
  .max(512)
  .refine((v) => decodedBase64UrlLength(v) === 65, {
    message: "Push p256dh key must be a 65-byte P-256 public key.",
  });

export const pushAuthSchema = z
  .string()
  .trim()
  .min(21)
  .max(256)
  .refine((v) => decodedBase64UrlLength(v) === 16, {
    message: "Push auth secret must be 16 bytes.",
  });

export const healthOutputSchema = z.object({
  ok: z.boolean(),
  timestamp: z.string().optional(),
});

export const healthReadyOutputSchema = z.object({
  ok: z.boolean(),
  db: z.enum(["ok", "unconfigured"]),
});

export const pushPublicKeyOutputSchema = z.object({
  publicKey: z.string(),
});

export const pushSubscribeInputSchema = z.object({
  endpoint: pushEndpointSchema,
  p256dh: pushP256dhSchema,
  auth: pushAuthSchema,
  anonToken: safeAnonTokenSchema.optional(),
  oldEndpoint: pushEndpointSchema.optional(),
  backgroundRotation: z.boolean().optional(),
});

export const pushSubscribeOutputSchema = z.object({
  ok: z.literal(true),
});

export const pushUnsubscribeInputSchema = z.object({
  endpoint: pushEndpointSchema,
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
export type HealthReadyOutput = z.infer<typeof healthReadyOutputSchema>;
export type PushPublicKeyOutput = z.infer<typeof pushPublicKeyOutputSchema>;
export type PushSubscribeInput = z.infer<typeof pushSubscribeInputSchema>;
export type PushSubscribeOutput = z.infer<typeof pushSubscribeOutputSchema>;
export type PushUnsubscribeInput = z.infer<typeof pushUnsubscribeInputSchema>;
export type PushUnsubscribeOutput = z.infer<typeof pushUnsubscribeOutputSchema>;
export type PushTestInput = z.infer<typeof pushTestInputSchema>;
export type PushTestOutput = z.infer<typeof pushTestOutputSchema>;
