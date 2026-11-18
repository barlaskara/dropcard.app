import type { PoolCategory, PoolOffer } from "./types";

export const VALID_POOL_CATEGORIES = new Set<PoolCategory>([
  "cafe",
  "festival",
  "party",
  "uni",
  "bar",
  "event",
  "other",
]);

export const POOL_CATEGORY_OPTIONS: { id: PoolCategory; label: string }[] = [
  { id: "cafe", label: "Café / Bistro" },
  { id: "festival", label: "Folk Festival" },
  { id: "party", label: "Organized Party" },
  { id: "uni", label: "Uni / Campus" },
  { id: "bar", label: "Bar / Lounge" },
  { id: "event", label: "Public Event" },
  { id: "other", label: "Other" },
];

export function isValidPoolCategory(value: unknown): value is PoolCategory {
  return typeof value === "string" && VALID_POOL_CATEGORIES.has(value as PoolCategory);
}

/** Parses either a short code (`my-venue-ab12`) or a full `/join/...?...` QR link. */
export function parsePoolJoinInput(raw: string): {
  poolId: string;
  name?: string;
  cat?: PoolCategory;
  offer?: Omit<PoolOffer, "redemptions">;
} | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  try {
    if (trimmed.includes("/join/")) {
      const url = trimmed.startsWith("http")
        ? new URL(trimmed)
        : new URL(trimmed, "https://matchbox.local");
      const parts = url.pathname.split("/join/");
      const id = decodeURIComponent(parts[1]?.split("/")[0] ?? "").trim();
      if (!id) return null;
      const name = url.searchParams.get("name") ?? undefined;
      const catParam = url.searchParams.get("cat");
      const cat = isValidPoolCategory(catParam) ? catParam : undefined;
      const offerTitle = url.searchParams.get("offer");
      const disc = url.searchParams.get("disc");
      const code = url.searchParams.get("code");
      const offer: Omit<PoolOffer, "redemptions"> | undefined =
        offerTitle && disc && code
          ? {
              title: offerTitle,
              discountLabel: disc,
              code,
              terms: `Order together at ${name ?? "the venue"} and show your mutual match thread.`,
              active: true,
            }
          : undefined;
      return { poolId: id, name, cat, offer };
    }
  } catch {
    // treat as plain code below
  }

  return { poolId: trimmed.toLowerCase() };
}

/** Human-readable fallback title derived from a pool short slug (e.g. `my-venue-ab12` -> `My Venue`). */
export function formatPoolFallbackName(poolId: string, providedName?: string): string {
  const clean = providedName?.trim();
  if (clean) return clean;
  const derived = poolId
    .replace(/-[a-z0-9]{4}$/i, "")
    .replace(/-/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
  return derived || "Hosted Space";
}

export function makeCouponCode(name: string): string {
  const prefix =
    name
      .trim()
      .toUpperCase()
      .replace(/[^A-Z0-9]+/g, " ")
      .trim()
      .split(/\s+/)[0]
      ?.slice(0, 7) || "MATCH";
  const suffix = Math.random().toString(36).slice(2, 5).toUpperCase();
  return `${prefix}-${suffix}`;
}
