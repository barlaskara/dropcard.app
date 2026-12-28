import { normalizeAndValidateBusinessEmail } from "@dropnote/contracts";

export interface FeatureGateConfig {
  radarSpacesEnabled: boolean;
  radarSpacesAllowlistEmails: string[];
  hostModeEnabled: boolean;
  hostModeAllowlistEmails: string[];
}

export type FeatureGateResult =
  | { allowed: true }
  | { allowed: false; code: "FEATURE_DISABLED"; message: string };

const HOST_MODE_API_PATHS = new Set<string>([
  "/api/spaces/create",
  "/api/spaces/toggle",
  "/api/spaces/delete",
  "/api/spaces/clear",
  "/api/spaces/settings",
  "/api/spaces/offer",
  "/api/spaces/offers/upsert",
  "/api/spaces/offers/delete",
]);

/**
 * Canonicalizes an email address for allowlist comparison (strips Gmail dots and `+tag`
 * aliases and maps `googlemail.com` -> `gmail.com`, while supporting custom domains).
 */
export function normalizeFeatureGateEmail(rawEmail: string | null | undefined): string | null {
  if (typeof rawEmail !== "string") return null;
  const trimmed = rawEmail.trim().toLowerCase();
  if (!trimmed || !trimmed.includes("@")) return null;

  const validated = normalizeAndValidateBusinessEmail(trimmed);
  if (validated.ok) {
    return validated.canonicalEmail;
  }
  return trimmed;
}

function isEmailInAllowlist(email: string | null | undefined, allowlist: string[]): boolean {
  const normalizedCaller = normalizeFeatureGateEmail(email);
  if (!normalizedCaller) {
    return false;
  }

  const allowedSet = new Set<string>();
  for (const entry of allowlist) {
    const normalizedEntry = normalizeFeatureGateEmail(entry);
    if (normalizedEntry) {
      allowedSet.add(normalizedEntry);
    }
  }

  return allowedSet.has(normalizedCaller);
}

/**
 * Identifies consumer Radar & Spaces API routes.
 * Host Portal (`/api/host-portal/*`, `/api/host-auth/*`), Admin Console (`/api/console/*`,
 * `/api/console-auth/*`), and AirNotes (`/api/airnotes/*`) are intentionally excluded.
 */
export function isRadarSpacesApiPath(path: string): boolean {
  const pathname = (path.split("?")[0] ?? "").trim();
  return pathname === "/api/spaces" || pathname.startsWith("/api/spaces/");
}

/**
 * Identifies consumer Host Mode mutation API routes.
 * Visitor routes, offer reads (`/api/spaces/offers/list`), and Space Feed moderation
 * (`/api/spaces/feed/moderate`, also used by Console Admins) are intentionally excluded.
 */
export function isHostModeApiPath(path: string): boolean {
  let pathname = (path.split("?")[0] ?? "").trim();
  if (pathname.length > 1) {
    pathname = pathname.replace(/\/+$/, "");
  }
  return HOST_MODE_API_PATHS.has(pathname);
}

export function isRadarSpacesEnabledForEmail(
  email: string | null | undefined,
  config: Pick<FeatureGateConfig, "radarSpacesEnabled" | "radarSpacesAllowlistEmails">,
): boolean {
  if (config.radarSpacesEnabled) {
    return true;
  }

  return isEmailInAllowlist(email, config.radarSpacesAllowlistEmails);
}

export function isHostModeEnabledForEmail(
  email: string | null | undefined,
  config: FeatureGateConfig,
): boolean {
  if (!isRadarSpacesEnabledForEmail(email, config)) {
    return false;
  }

  if (config.hostModeEnabled) {
    return true;
  }

  return isEmailInAllowlist(email, config.hostModeAllowlistEmails);
}

export function evaluateFeatureGatePolicy(
  input: FeatureGateConfig & {
    path: string;
    email: string | null | undefined;
  },
): FeatureGateResult {
  if (!isRadarSpacesApiPath(input.path)) {
    return { allowed: true };
  }

  if (!isRadarSpacesEnabledForEmail(input.email, input)) {
    return {
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Radar and Spaces are currently disabled for this release.",
    };
  }

  if (isHostModeApiPath(input.path) && !isHostModeEnabledForEmail(input.email, input)) {
    return {
      allowed: false,
      code: "FEATURE_DISABLED",
      message: "Consumer Host Mode is currently disabled for this release.",
    };
  }

  return { allowed: true };
}
