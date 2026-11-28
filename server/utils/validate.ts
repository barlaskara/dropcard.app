import type { H3Event } from "h3";
import { getRequestIP } from "h3";
import type { z, ZodType } from "zod";
export {
  hexBitmapSchema,
  safeAnonTokenSchema,
  safeHttpUrlSchema,
  safeHttpsUrlSchema,
  safeShortIdSchema,
  safeSpaceSlugSchema,
} from "@dropnote/contracts";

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
const MAX_RATE_BUCKETS = 10_000;
let lastRatePrune = 0;

export function enforceRateLimit(
  event: H3Event,
  namespace: string,
  maxRequests: number,
  windowMs: number,
): void {
  const now = Date.now();
  if (now - lastRatePrune > 60_000 || rateBuckets.size >= MAX_RATE_BUCKETS) {
    lastRatePrune = now;
    for (const [k, b] of rateBuckets) {
      if (b.resetAt <= now) rateBuckets.delete(k);
    }
    if (rateBuckets.size >= MAX_RATE_BUCKETS) {
      const overflow = rateBuckets.size - MAX_RATE_BUCKETS + 1;
      let removed = 0;
      for (const k of rateBuckets.keys()) {
        rateBuckets.delete(k);
        if (++removed >= overflow) break;
      }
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
