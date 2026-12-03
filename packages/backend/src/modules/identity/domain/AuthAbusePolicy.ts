import {
  normalizeAndValidateBusinessEmail,
  normalizeAndValidateTrustedEmail,
} from "@dropnote/contracts";
import { computeEmailHmac } from "./EmailHmac";

export const DEVICE_ABUSE_BLOCK_HOURS = 24;
export const IP_STRIKE_WINDOW_MINUTES = 15;
export const IP_COOLDOWN_THRESHOLD = 3;
export const IP_COOLDOWN_MINUTES = 15;

export interface AbuseQueryExecutor {
  query(
    text: string,
    values?: unknown[],
  ): Promise<{ rows: unknown[]; rowCount?: number | null }>;
}

export interface AbuseIdentifiers {
  deviceIdentifier: string | null;
  ipStrikeIdentifier: string | null;
  ipCooldownIdentifier: string | null;
}

export type CallerAbuseStatus = "ok" | "device_blocked" | "ip_cooldown";

export type AuthEmailEvaluationResult =
  | {
      ok: true;
      canonicalEmail: string;
      domain: string;
      isAdmin: boolean;
    }
  | {
      ok: false;
      code: "INVALID_EMAIL" | "UNTRUSTED_DOMAIN" | "DISPOSABLE_DOMAIN";
      message: string;
    };

/**
 * Extracts the signed `mb_device` cookie value from request headers, if present.
 */
export function extractDeviceCookie(headers: Headers | undefined): string | null {
  if (!headers) return null;
  const cookieHeader = headers.get("cookie") ?? "";
  const match = cookieHeader.match(/(?:^|;\s*)mb_device=([^;]+)/);
  const value = match?.[1]?.trim();
  return value || null;
}

/**
 * Resolves the client IP only when running behind a trusted reverse proxy (`trustProxy = true`),
 * preventing direct-to-origin header spoofing of `cf-connecting-ip` / `x-forwarded-for`.
 */
export function extractClientIp(
  headers: Headers | undefined,
  trustProxy: boolean,
): string | null {
  if (!headers || !trustProxy) return null;

  const cfIp = headers.get("cf-connecting-ip")?.trim();
  if (cfIp) return cfIp;

  const vercelIp = headers.get("x-vercel-forwarded-for")?.split(",")[0]?.trim();
  if (vercelIp) return vercelIp;

  const forwardedFirst = headers.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwardedFirst) return forwardedFirst;

  const realIp = headers.get("x-real-ip")?.trim();
  return realIp || null;
}

/**
 * Builds HMAC-hashed abuse tracking identifiers scoped to the caller's device cookie
 * and (when trusted) client IP.
 */
export function buildAbuseIdentifiers(
  headers: Headers | undefined,
  pepper: string,
  trustProxy: boolean,
): AbuseIdentifiers {
  const deviceCookie = extractDeviceCookie(headers);
  const clientIp = extractClientIp(headers, trustProxy);
  const ipHash = clientIp ? computeEmailHmac(clientIp, pepper) : null;

  return {
    deviceIdentifier: deviceCookie
      ? `abuse_block:dev:${computeEmailHmac(deviceCookie, pepper)}`
      : null,
    ipStrikeIdentifier: ipHash ? `abuse_ip_strikes:${ipHash}` : null,
    ipCooldownIdentifier: ipHash ? `abuse_cooldown:ip:${ipHash}` : null,
  };
}

/**
 * Checks whether the caller is currently blocked at the device level or in a short
 * network strike cooldown.
 */
export async function checkCallerAbuseStatus(
  pool: AbuseQueryExecutor,
  ids: AbuseIdentifiers,
): Promise<CallerAbuseStatus> {
  const targets = [ids.deviceIdentifier, ids.ipCooldownIdentifier].filter(
    (id): id is string => Boolean(id),
  );
  if (targets.length === 0) return "ok";

  const res = await pool.query(
    `SELECT identifier
     FROM public.auth_verifications
     WHERE identifier = ANY($1::text[])
       AND expires_at > now()`,
    [targets],
  );

  const active = new Set(
    (res.rows as Array<{ identifier?: string }>)
      .map((r) => r.identifier)
      .filter((id): id is string => typeof id === "string"),
  );

  if (ids.deviceIdentifier && active.has(ids.deviceIdentifier)) {
    return "device_blocked";
  }
  if (ids.ipCooldownIdentifier && active.has(ids.ipCooldownIdentifier)) {
    return "ip_cooldown";
  }
  return "ok";
}

async function replaceVerificationEntry(
  pool: AbuseQueryExecutor,
  identifier: string,
  value: string,
  expiresAtIso: string,
): Promise<void> {
  await pool.query(`DELETE FROM public.auth_verifications WHERE identifier = $1`, [
    identifier,
  ]);
  await pool.query(
    `INSERT INTO public.auth_verifications (identifier, value, expires_at)
     VALUES ($1, $2, $3)`,
    [identifier, value, expiresAtIso],
  );
}

/**
 * Records a disposable-email abuse attempt:
 * - Hard-blocks the offending `mb_device` for 24 hours.
 * - Increments a 15-minute IP strike counter (never an immediate 24h NAT/Wi-Fi ban)
 *   and triggers a short 15-minute IP cooldown only after repeated attempts (`>= 3`).
 */
export async function recordDisposableEmailAttempt(
  pool: AbuseQueryExecutor,
  ids: AbuseIdentifiers,
  nowMs = Date.now(),
): Promise<void> {
  try {
    if (ids.deviceIdentifier) {
      const deviceExpiresAt = new Date(
        nowMs + DEVICE_ABUSE_BLOCK_HOURS * 60 * 60 * 1000,
      ).toISOString();
      await replaceVerificationEntry(
        pool,
        ids.deviceIdentifier,
        "disposable_email",
        deviceExpiresAt,
      );
    }

    if (ids.ipStrikeIdentifier && ids.ipCooldownIdentifier) {
      const strikeRes = await pool.query(
        `SELECT value
         FROM public.auth_verifications
         WHERE identifier = $1
           AND expires_at > now()
         LIMIT 1`,
        [ids.ipStrikeIdentifier],
      );
      const rawCount = (strikeRes.rows[0] as { value?: string } | undefined)?.value;
      const parsed = rawCount ? Number.parseInt(rawCount, 10) : 0;
      const currentCount = Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
      const nextCount = currentCount + 1;

      const strikeExpiresAt = new Date(
        nowMs + IP_STRIKE_WINDOW_MINUTES * 60 * 1000,
      ).toISOString();
      await replaceVerificationEntry(
        pool,
        ids.ipStrikeIdentifier,
        String(nextCount),
        strikeExpiresAt,
      );

      if (nextCount >= IP_COOLDOWN_THRESHOLD) {
        const cooldownExpiresAt = new Date(
          nowMs + IP_COOLDOWN_MINUTES * 60 * 1000,
        ).toISOString();
        await replaceVerificationEntry(
          pool,
          ids.ipCooldownIdentifier,
          "disposable_email_cooldown",
          cooldownExpiresAt,
        );
      }
    }
  } catch {
    /* non-fatal: keep rejection clean even if storage fails */
  }
}

/**
 * Normalizes `DROPNOTE_ADMIN_EMAILS` using the business/admin validator so custom
 * operator domains (such as `@dropnote.ch`) are preserved while skipping invalid or
 * disposable entries.
 */
export function buildNormalizedAdminEmailSet(adminEmails: string[]): Set<string> {
  const normalized = new Set<string>();
  for (const rawAdmin of adminEmails) {
    const trimmed = rawAdmin.trim();
    if (!trimmed) continue;
    const check = normalizeAndValidateBusinessEmail(trimmed);
    if (check.ok) {
      normalized.add(check.canonicalEmail);
    }
  }
  return normalized;
}

/**
 * Evaluates an incoming auth email:
 * - Explicit `DROPNOTE_ADMIN_EMAILS` pass via business/admin normalization (allowing custom domains).
 * - All other emails must pass DropNote's strict consumer personal-domain allowlist.
 */
export function evaluateAuthEmail(
  rawEmail: string,
  normalizedAdminEmails: ReadonlySet<string>,
): AuthEmailEvaluationResult {
  if (normalizedAdminEmails.size > 0) {
    const adminCheck = normalizeAndValidateBusinessEmail(rawEmail);
    if (adminCheck.ok && normalizedAdminEmails.has(adminCheck.canonicalEmail)) {
      return {
        ok: true,
        canonicalEmail: adminCheck.canonicalEmail,
        domain: adminCheck.domain,
        isAdmin: true,
      };
    }
  }

  const consumerCheck = normalizeAndValidateTrustedEmail(rawEmail);
  if (!consumerCheck.ok) {
    return consumerCheck;
  }

  return {
    ok: true,
    canonicalEmail: consumerCheck.canonicalEmail,
    domain: consumerCheck.domain,
    isAdmin: normalizedAdminEmails.has(consumerCheck.canonicalEmail),
  };
}
