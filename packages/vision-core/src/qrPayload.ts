export type QrPoolCategory = "cafe" | "festival" | "party" | "uni" | "bar" | "event" | "other";

const VALID_POOL_CATEGORIES = new Set<QrPoolCategory>([
  "cafe",
  "festival",
  "party",
  "uni",
  "bar",
  "event",
  "other",
]);

function isValidQrPoolCategory(v: string | null | undefined): v is QrPoolCategory {
  return Boolean(v && VALID_POOL_CATEGORIES.has(v as QrPoolCategory));
}

export type ScannedQrTarget =
  | {
      kind: "join";
      poolId: string;
      search: {
        name?: string;
        cat?: QrPoolCategory;
        offer?: string;
        disc?: string;
        code?: string;
      };
    }
  | { kind: "note"; shortId: string };

/**
 * Parses any DropNote QR payload (full URL or path) into a clean in-app target.
 * Supports `/join/<spaceId>`, `/s/<shortId>`, and `/n/<shortId>`.
 */
export function parseScannedQrPayload(raw: string): ScannedQrTarget | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  let url: URL;
  try {
    url =
      trimmed.startsWith("http://") || trimmed.startsWith("https://")
        ? new URL(trimmed)
        : trimmed.startsWith("/")
          ? new URL(trimmed, "https://dropnote.ch")
          : new URL(`/${trimmed}`, "https://dropnote.ch");
  } catch {
    return null;
  }

  const pathname = url.pathname.replace(/\/+$/, "");

  const joinMatch = pathname.match(/^\/(?:join|s)\/([^/]+)$/);
  if (joinMatch?.[1]) {
    const poolId = decodeURIComponent(joinMatch[1]).trim();
    if (!poolId) return null;
    const rawCat = url.searchParams.get("cat");
    return {
      kind: "join",
      poolId,
      search: {
        name: url.searchParams.get("name") ?? undefined,
        cat: isValidQrPoolCategory(rawCat) ? rawCat : undefined,
        offer: url.searchParams.get("offer") ?? undefined,
        disc: url.searchParams.get("disc") ?? undefined,
        code: url.searchParams.get("code") ?? undefined,
      },
    };
  }

  const noteMatch = pathname.match(/^\/(?:n|scan)\/([^/]+)$/);
  if (noteMatch?.[1]) {
    const shortId = decodeURIComponent(noteMatch[1]).trim();
    if (shortId) return { kind: "note", shortId };
  }

  return null;
}
