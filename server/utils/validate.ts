import process from "node:process";
import type { H3Event } from "h3";
import { getRequestHeaders, getRequestIP, setResponseHeader } from "h3";
import type { z, ZodType } from "zod";
import { getDbPool, hasConfiguredDatabase } from "./db";
import { resolveDropNoteRuntimeEnv } from "./runtime-env";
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
 * Resolves the caller's IP safely:
 * - Only honors forwarded headers (`cf-connecting-ip`, `x-vercel-forwarded-for`,
 *   `x-forwarded-for`, `x-real-ip`) when `trustProxy` is enabled.
 * - Falls back to the direct socket IP otherwise, preventing `X-Forwarded-For` spoofing.
 */
export function resolveClientIpFromHeaders(input: {
  headers: Record<string, string | string[] | undefined>;
  socketIp?: string | null;
  trustProxy: boolean;
}): string {
  const readHeader = (name: string): string => {
    const val = input.headers[name];
    if (typeof val === "string") return val.trim();
    if (Array.isArray(val) && typeof val[0] === "string") return val[0].trim();
    return "";
  };

  if (input.trustProxy) {
    const cfIp = readHeader("cf-connecting-ip");
    if (cfIp) return cfIp;

    const vercelIp = readHeader("x-vercel-forwarded-for").split(",")[0]?.trim();
    if (vercelIp) return vercelIp;

    const forwardedFirst = readHeader("x-forwarded-for").split(",")[0]?.trim();
    if (forwardedFirst) return forwardedFirst;

    const realIp = readHeader("x-real-ip");
    if (realIp) return realIp;
  }

  return input.socketIp?.trim() || "unknown";
}

/**
 * Fallback in-memory fixed-window rate limiter used only when no database is
 * configured or if Migration 08 (`consume_rate_limit_atomic`) is not yet applied.
 */
type Bucket = { count: number; resetAt: number };
const rateBuckets = new Map<string, Bucket>();
const MAX_RATE_BUCKETS = 10_000;
let lastRatePrune = 0;
let lastDbRateLimitWarnAt = 0;

function enforceInMemoryRateLimit(
  event: H3Event,
  key: string,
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

  const existing = rateBuckets.get(key);

  if (!existing || existing.resetAt <= now) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return;
  }

  existing.count += 1;
  if (existing.count > maxRequests) {
    const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1000));
    setResponseHeader(event, "Retry-After", retryAfterSec);
    throw createError({
      statusCode: 429,
      statusMessage: "Too many requests. Please wait a moment and try again.",
    });
  }
}

/**
 * Shared PostgreSQL-backed fixed-window rate limiter for sensitive API endpoints
 * across multiple Node.js instances, with TRUST_PROXY-aware IP extraction.
 */
export async function enforceRateLimit(
  event: H3Event,
  namespace: string,
  maxRequests: number,
  windowMs: number,
): Promise<void> {
  const { trustProxy } = resolveDropNoteRuntimeEnv(process.env);
  const rawHeaders = getRequestHeaders(event);
  const ip = resolveClientIpFromHeaders({
    headers: rawHeaders,
    socketIp: getRequestIP(event, { xForwardedFor: false }),
    trustProxy,
  });
  const key = `${namespace}:${ip}`;

  if (hasConfiguredDatabase()) {
    try {
      const res = await getDbPool().query(
        `SELECT allowed, current_count, retry_after_ms
         FROM public.consume_rate_limit_atomic($1, $2::int, $3::bigint)`,
        [key, Math.max(1, maxRequests), Math.max(1000, windowMs)],
      );
      const row = res.rows[0] as
        | { allowed?: boolean; retry_after_ms?: number }
        | undefined;
      if (row && row.allowed === false) {
        const retryAfterSec = Math.max(
          1,
          Math.ceil((Number(row.retry_after_ms) || windowMs) / 1000),
        );
        setResponseHeader(event, "Retry-After", retryAfterSec);
        throw createError({
          statusCode: 429,
          statusMessage: "Too many requests. Please wait a moment and try again.",
        });
      }
      return;
    } catch (err) {
      if (
        err &&
        typeof err === "object" &&
        "statusCode" in err &&
        (err as { statusCode?: number }).statusCode === 429
      ) {
        throw err;
      }
      const now = Date.now();
      if (now - lastDbRateLimitWarnAt > 60_000) {
        lastDbRateLimitWarnAt = now;
        console.warn(
          "[rate-limit] Falling back to in-memory bucket:",
          err instanceof Error ? err.message : String(err),
        );
      }
    }
  }

  enforceInMemoryRateLimit(event, key, maxRequests, windowMs);
}
