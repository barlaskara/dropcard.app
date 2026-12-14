import {
  DEFAULT_DROPNOTE_ORIGIN,
  FRONT_QR_DEFAULT_MM,
  clampFrontQrSizeMm,
  createDefaultCardCopy,
  createDefaultCardVisibility,
  createDefaultFlyerCopy,
  createDefaultFlyerVisibility,
  normalizeHostLabel,
  normalizeWebsiteUrl,
  type CardColorMode,
  type CardSideMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type FlyerCopy,
  type FlyerVisibility,
  type OriginMode,
  type PrintLocale,
  type PrintTab,
  type TextScale,
} from "./types";

export const PRINT_KIT_STORAGE_KEY = "dropnote.print_kit.config.v1";

export interface PrintKitConfig {
  version: 1;
  locale: PrintLocale;
  tab: PrintTab;
  originMode: OriginMode;
  customWebsiteUrl: string;
  colorMode: CardColorMode;
  textScale: TextScale;
  sideMode: CardSideMode;
  cardCount: number;
  frontQrSizeMm: number;
  cardVisibility: CardVisibility;
  flyerVisibility: FlyerVisibility;
  cardCopy: DropCodeCardCopy;
  flyerCopy: FlyerCopy;
}

const VALID_LOCALES: readonly PrintLocale[] = ["en", "de"];
const VALID_TABS: readonly PrintTab[] = ["cards", "flyer"];
const VALID_ORIGIN_MODES: readonly OriginMode[] = ["domain", "preview", "custom"];
const VALID_COLOR_MODES: readonly CardColorMode[] = ["ink-saver", "monochrome"];
const VALID_TEXT_SCALES: readonly TextScale[] = ["compact", "standard", "large"];
const VALID_SIDE_MODES: readonly CardSideMode[] = ["both", "foldable", "front", "back"];

function pickEnum<T extends string>(
  value: unknown,
  allowed: readonly T[],
  fallback: T,
): T {
  return typeof value === "string" && (allowed as readonly string[]).includes(value)
    ? (value as T)
    : fallback;
}

function mergeBooleans<T extends object>(defaults: T, incoming: unknown): T {
  const out = { ...defaults };
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    return out;
  }
  const source = incoming as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const val = source[key as string];
    if (typeof val === "boolean") {
      out[key] = val as T[keyof T];
    }
  }
  return out;
}

function mergeStrings<T extends object>(defaults: T, incoming: unknown): T {
  const out = { ...defaults };
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) {
    return out;
  }
  const source = incoming as Record<string, unknown>;
  for (const key of Object.keys(defaults) as (keyof T)[]) {
    const val = source[key as string];
    if (typeof val === "string") {
      out[key] = val as T[keyof T];
    }
  }
  return out;
}

export function createDefaultPrintKitConfig(options?: {
  locale?: PrintLocale;
  hostLabel?: string;
  venueTag?: string;
  venueLine?: string;
}): PrintKitConfig {
  const locale = options?.locale ?? "en";
  const hostLabel = options?.hostLabel ?? normalizeHostLabel(DEFAULT_DROPNOTE_ORIGIN);
  return {
    version: 1,
    locale,
    tab: "cards",
    originMode: "domain",
    customWebsiteUrl: DEFAULT_DROPNOTE_ORIGIN,
    colorMode: "ink-saver",
    textScale: "standard",
    sideMode: "both",
    cardCount: 12,
    frontQrSizeMm: FRONT_QR_DEFAULT_MM,
    cardVisibility: createDefaultCardVisibility(),
    flyerVisibility: createDefaultFlyerVisibility(),
    cardCopy: createDefaultCardCopy(hostLabel, options?.venueTag ?? "", locale),
    flyerCopy: createDefaultFlyerCopy(hostLabel, options?.venueLine ?? "", locale),
  };
}

export function serializePrintKitConfig(config: PrintKitConfig): string {
  return JSON.stringify(config, null, 2);
}

export function parsePrintKitConfig(
  input: string | unknown,
): { ok: true; config: PrintKitConfig } | { ok: false; error: string } {
  let raw: unknown = input;
  if (typeof input === "string") {
    try {
      raw = JSON.parse(input);
    } catch {
      return { ok: false, error: "Invalid JSON file. Could not parse Print Kit configuration." };
    }
  }

  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Print Kit JSON must be an object." };
  }

  const obj = raw as Record<string, unknown>;
  const locale = pickEnum(obj.locale, VALID_LOCALES, "en");
  const originMode = pickEnum(obj.originMode, VALID_ORIGIN_MODES, "domain");
  const customWebsiteUrl =
    typeof obj.customWebsiteUrl === "string" && obj.customWebsiteUrl.trim()
      ? normalizeWebsiteUrl(obj.customWebsiteUrl, DEFAULT_DROPNOTE_ORIGIN)
      : DEFAULT_DROPNOTE_ORIGIN;
  const hostLabel = normalizeHostLabel(
    originMode === "custom" ? customWebsiteUrl : DEFAULT_DROPNOTE_ORIGIN,
  );

  const sideMode = pickEnum(obj.sideMode, VALID_SIDE_MODES, "both");
  const rawCount = typeof obj.cardCount === "number" ? Math.round(obj.cardCount) : 12;
  const clampedCount = Number.isFinite(rawCount)
    ? Math.min(48, Math.max(1, rawCount))
    : 12;
  const cardCount =
    sideMode === "foldable" && clampedCount > 6 ? 6 : clampedCount;

  const frontQrSizeMm =
    typeof obj.frontQrSizeMm === "number"
      ? clampFrontQrSizeMm(obj.frontQrSizeMm)
      : FRONT_QR_DEFAULT_MM;

  const defaultCardCopy = createDefaultCardCopy(hostLabel, "", locale);
  const defaultFlyerCopy = createDefaultFlyerCopy(hostLabel, "", locale);

  return {
    ok: true,
    config: {
      version: 1,
      locale,
      tab: pickEnum(obj.tab, VALID_TABS, "cards"),
      originMode,
      customWebsiteUrl,
      colorMode: pickEnum(obj.colorMode, VALID_COLOR_MODES, "ink-saver"),
      textScale: pickEnum(obj.textScale, VALID_TEXT_SCALES, "standard"),
      sideMode,
      cardCount,
      frontQrSizeMm,
      cardVisibility: mergeBooleans(createDefaultCardVisibility(), obj.cardVisibility),
      flyerVisibility: mergeBooleans(createDefaultFlyerVisibility(), obj.flyerVisibility),
      cardCopy: mergeStrings(defaultCardCopy, obj.cardCopy),
      flyerCopy: mergeStrings(defaultFlyerCopy, obj.flyerCopy),
    },
  };
}

/**
 * Replaces fields that still equal `previousDefaults` with `nextDefaults`,
 * while preserving any user-customized fields and reporting which keys were kept.
 */
export function applyDefaultsPreservingCustom<T extends object>(
  current: T,
  previousDefaults: T,
  nextDefaults: T,
): { next: T; preservedKeys: (keyof T)[] } {
  const next = { ...current };
  const preservedKeys: (keyof T)[] = [];

  for (const key of Object.keys(nextDefaults) as (keyof T)[]) {
    if (current[key] === previousDefaults[key]) {
      next[key] = nextDefaults[key];
    } else {
      preservedKeys.push(key);
    }
  }

  return { next, preservedKeys };
}

export function loadStoredPrintKitConfig(): PrintKitConfig | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PRINT_KIT_STORAGE_KEY);
    if (!raw) return null;
    const parsed = parsePrintKitConfig(raw);
    return parsed.ok ? parsed.config : null;
  } catch {
    return null;
  }
}

export function saveStoredPrintKitConfig(config: PrintKitConfig): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PRINT_KIT_STORAGE_KEY, serializePrintKitConfig(config));
  } catch {
    // Ignore storage quota or private browsing errors
  }
}

export function clearStoredPrintKitConfig(): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(PRINT_KIT_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
