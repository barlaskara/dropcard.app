import { resolvePlaneFromHostname } from "../../shared/plane";

export interface PlaneIsolationPolicyInput {
  path: string;
  host: string | null | undefined;
  isProduction: boolean;
}

export type PlaneIsolationPolicyResult = { allowed: true } | { allowed: false };

function matchesPrefix(path: string, prefix: string): boolean {
  const pathname = (path.split("?")[0] ?? "").trim();
  return pathname === prefix || pathname.startsWith(`${prefix}/`);
}

/**
 * Enforces server-side subdomain isolation for Admin Console and Host Portal APIs
 * in production so console/host APIs cannot be reached through sibling hostnames.
 */
export function evaluatePlaneIsolationPolicy(
  input: PlaneIsolationPolicyInput,
): PlaneIsolationPolicyResult {
  if (!input.isProduction) {
    return { allowed: true };
  }

  const plane = resolvePlaneFromHostname(input.host);
  if (
    (matchesPrefix(input.path, "/api/console") ||
      matchesPrefix(input.path, "/api/console-auth")) &&
    plane !== "console"
  ) {
    return { allowed: false };
  }

  if (
    (matchesPrefix(input.path, "/api/host-portal") ||
      matchesPrefix(input.path, "/api/host-auth")) &&
    plane !== "host"
  ) {
    return { allowed: false };
  }

  return { allowed: true };
}
