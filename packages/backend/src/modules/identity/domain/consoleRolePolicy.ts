import {
  normalizeAndValidateBusinessEmail,
  type ConsoleAdminRoleDto,
} from "@dropnote/contracts";
import { buildNormalizedAdminEmailSet } from "./AuthAbusePolicy";

export interface ResolveConsoleRoleInput {
  email: string | null | undefined;
  dbRole?: string | null;
  bannedAt?: unknown;
  adminEmails: readonly string[];
  moderatorEmails?: readonly string[];
}

/**
 * Resolves the effective Admin Console role on every request and session creation:
 * - Banned or invalid emails are always denied (`null`).
 * - `DROPNOTE_ADMIN_EMAILS` is the break-glass root (`super_admin`).
 * - `DROPNOTE_MODERATOR_EMAILS` grants `moderator`.
 * - An existing DB row with `role === 'moderator'` stays `moderator`.
 * - Removing an email from `DROPNOTE_ADMIN_EMAILS` immediately revokes stale
 *   `dbRole === 'super_admin'` rows instead of silently downgrading them.
 */
export function resolveEffectiveConsoleRole(
  input: ResolveConsoleRoleInput,
): ConsoleAdminRoleDto | null {
  if (input.bannedAt != null) return null;
  if (typeof input.email !== "string") return null;

  const check = normalizeAndValidateBusinessEmail(input.email);
  if (!check.ok) return null;

  const adminSet = buildNormalizedAdminEmailSet([...input.adminEmails]);
  if (adminSet.has(check.canonicalEmail)) {
    return "super_admin";
  }

  const moderatorSet = buildNormalizedAdminEmailSet([...(input.moderatorEmails ?? [])]);
  if (moderatorSet.has(check.canonicalEmail)) {
    return "moderator";
  }

  if (input.dbRole === "moderator") {
    return "moderator";
  }

  return null;
}

export function hasConsoleRole(
  actual: ConsoleAdminRoleDto,
  required: ConsoleAdminRoleDto,
): boolean {
  return required === "moderator" || actual === "super_admin";
}
