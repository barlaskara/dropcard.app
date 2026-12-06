import { normalizeAndValidateBusinessEmail } from "@dropnote/contracts";

export interface FeatureGateConfig {
  radarSpacesEnabled: boolean;
  radarSpacesAllowlistEmails: string[];
}

export type FeatureGateResult =
  | { allowed: true }
  | { allowed: false; code: "FEATURE_DISABLED"; message: string };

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

/**
 * Identifies consumer Radar & Spaces API routes.
 * Host Portal (`/api/host-portal/*`, `/api/host-auth/*`), Admin Console (`/api/console/*`,
 * `/api/console-auth/*`), and AirNotes (`/api/airnotes/*`) are intentionally excluded.
 */
export function isRadarSpacesApiPath(path: string): boolean {
  const pathname = (path.split("?")[0] ?? "").trim();
  return pathname === "/api/spaces" || pathname.startsWith("/api/spaces/");
}

export function isRadarSpacesEnabledForEmail(
  email: string | null | undefined,
  config: FeatureGateConfig,
): boolean {
  if (config.radarSpacesEnabled) {
    return true;
  }

  const normalizedCaller = normalizeFeatureGateEmail(email);
  if (!normalizedCaller) {
    return false;
  }

  const allowedSet = new Set<string>();
  for (const entry of config.radarSpacesAllowlistEmails) {
    const normalizedEntry = normalizeFeatureGateEmail(entry);
    if (normalizedEntry) {
      allowedSet.add(normalizedEntry);
    }
  }

  return allowedSet.has(normalizedCaller);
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

  if (isRadarSpacesEnabledForEmail(input.email, input)) {
    return { allowed: true };
  }

  return {
    allowed: false,
    code: "FEATURE_DISABLED",
    message: "Radar and Spaces are currently disabled for this release.",
  };
}
