import type { H3Event } from "h3";
import { getRequestIP } from "h3";
import { z, type ZodType } from "zod";

/**
 * Strict reusable validation schemas that prevent PostgREST filter injection,
 * SQL wildcard (`%` / `_`) abuse, and unsafe URL schemes (`javascript:`, `data:`).
 */
export const safeAnonTokenSchema = z
  .string()
  .min(16)
  .max(128)
  .regex(/^[a-zA-Z0-9._:-]+$/, "Invalid session token format.");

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

/**
 * Reads and validates a Nitro JSON request body with Zod, consistently
 * returning HTTP 400 with a clean message instead of an unhandled 500 ZodError.
 */
export async function readValidatedBodySafe<T extends ZodType>(
  event: H3Event,
  schema: T,
  options?: { allowEmpty?: boolean; fallbackMessage?: string },
): Promise<z.infer<T>> {
  const raw = options?.allowEmpty
    ? ((await readBody(event).catch(() => ({}))) ?? {})
    : ((await readBody(event).catch(() => null)) ?? {});

  const parsed = schema.safeParse(raw);
  if (!parsed.success) {
    throw createError({
      statusCode: 400,
      statusMessage:
        parsed.error.issues[0]?.message || options?.fallbackMessage || "Invalid request payload.",
    });
  }
  return parsed.data;
}

/**
 * Lightweight in-memory fixed-window rate limiter for sensitive API endpoints
 * (e.g., 6-digit code lookup/claim, pairing code redemption, doodle matching).
 */
type Bucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, Bucket>();
let lastRatePrune = 0;

export function enforceRateLimit(
  event: H3Event,
  namespace: string,
  maxRequests: number,
  windowMs: number,
): void {
  const now = Date.now();
  if (now - lastRatePrune > 60_000) {
    lastRatePrune = now;
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
  }

  const ip = getRequestIP(event, { xForwardedFor: true }) || "unknown";
  const key = `${namespace}:${ip}`;
  const existing = rateBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    throw createError({
      statusCode: 429,
      statusMessage: "Too many requests. Please wait a moment and try again.",
    });
  }
}
