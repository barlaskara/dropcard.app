export type DropNotePlane = "consumer" | "host" | "console";

/**
 * Resolves the DropNote surface plane from a request hostname (ignoring port).
 * - `host.*` -> Host Portal (`host.dropnote.ch`, `host.localhost`, `host.dropnote.test`)
 * - `console.*` -> Admin Console (`console.dropnote.ch`, `console.localhost`, `console.dropnote.test`)
 * - everything else -> Consumer App (`dropnote.ch`, `www.dropnote.ch`, `localhost`, etc.)
 */
export function resolvePlaneFromHostname(rawHost: string | null | undefined): DropNotePlane {
  if (!rawHost) return "consumer";
  const host = rawHost.trim().toLowerCase().split(":")[0] ?? "";
  if (!host) return "consumer";
  if (host === "host" || host.startsWith("host.")) return "host";
  if (host === "console" || host.startsWith("console.")) return "console";
  return "consumer";
}

function resolveBaseDomainForPlane(hostname: string): string {
  const lower = hostname.toLowerCase();
  if (lower.startsWith("host.")) return lower.slice("host.".length);
  if (lower.startsWith("console.")) return lower.slice("console.".length);
  if (lower.startsWith("www.")) return lower.slice("www.".length);
  return lower;
}

/**
 * Builds the canonical cross-plane URL from a sibling plane origin.
 * Handles `localhost` (`localhost:3000` <-> `host.localhost:3000` <-> `console.localhost:3000`),
 * `*.test`, and production domains (`dropnote.ch` <-> `host.dropnote.ch` <-> `console.dropnote.ch`).
 */
export function buildPlaneUrl(
  plane: DropNotePlane,
  currentOrigin: string,
  path = "/",
): string {
  const normalizedPath = path.startsWith("/") ? path : `/${path}`;
  try {
    const parsed = new URL(currentOrigin);
    const portSuffix = parsed.port ? `:${parsed.port}` : "";
    const host = parsed.hostname.toLowerCase();

    if (host === "127.0.0.1" || host === "[::1]") {
      const targetHost =
        plane === "consumer" ? "localhost" : `${plane}.localhost`;
      return `${parsed.protocol}//${targetHost}${portSuffix}${normalizedPath}`;
    }

    const baseHost = resolveBaseDomainForPlane(host);
    const targetHost =
      plane === "consumer" ? baseHost : `${plane}.${baseHost}`;
    return `${parsed.protocol}//${targetHost}${portSuffix}${normalizedPath}`;
  } catch {
    return normalizedPath;
  }
}
