import printKitDefaults from "./defaults.json";

export type PrintTab = "cards" | "flyer";

export type PrintLocale = "en" | "de";

export const PRINT_LOCALES: readonly {
  id: PrintLocale;
  label: string;
  nativeLabel: string;
}[] = [
  { id: "en", label: "English", nativeLabel: "English" },
  { id: "de", label: "German", nativeLabel: "Deutsch" },
];

export type TextScale = "compact" | "standard" | "large";

export const TEXT_SCALE_FACTORS: Record<TextScale, number> = {
  compact: 0.88,
  standard: 1,
  large: 1.12,
};

export type OriginMode = "domain" | "preview" | "custom";

export type CardSideMode = "both" | "foldable" | "front" | "back";

/**
 * - `"ink-saver"`: Crisp white card surfaces (optimal OpenCV contrast) with lightweight
 *   logo pastel accents from `public/icon.svg`.
 * - `"monochrome"`: Pure black & white ink-saver mode for monochrome printers.
 */
export type CardColorMode = "ink-saver" | "monochrome";

export const FRONT_QR_MIN_MM = 8;
export const FRONT_QR_MAX_MM = 15;
export const FRONT_QR_DEFAULT_MM = 11.5;
export const CHAT_ID_LENGTH = 6;

export interface DropCodeCardCopy {
  frontHeadline: string;
  frontSubline: string;
  venueTag: string;
  frontChatIdLabel: string;
  frontChatIdValue: string;
  frontQrCaption: string;
  backNotice: string;
  receiverHeading: string;
  receiverBody: string;
  senderHeading: string;
  senderBody: string;
  ageHeading: string;
  ageBody: string;
  safetyHeading: string;
  safetyBody: string;
  footerNote: string;
}

export interface FlyerCopy {
  headline: string;
  subline: string;
  venueLine: string;
  qrCaption: string;
  howItWorksLabel: string;
  step1Title: string;
  step1Body: string;
  step2Title: string;
  step2Body: string;
  step3Title: string;
  step3Body: string;
  safetyLine: string;
  starterCardLabel: string;
  starterCardHint: string;
  footerTagline: string;
}

export interface SheetCopy {
  foldableTitle: string;
  foldableMeta: string;
  frontTitle: string;
  backTitle: string;
  duplexMeta: string;
  pageSuffix: string;
}

export interface CardVisibility {
  brandIcon: boolean;
  accentBar: boolean;
  centerHint: boolean;
  cardNumbers: boolean;
  cutBorder: boolean;
  cropMarks: boolean;
  sheetHeader: boolean;
  edgeTrimTicks: boolean;
  frontChatIdBox: boolean;
  frontQr: boolean;
  frontQrCaption: boolean;
  frontHeadline: boolean;
  hostUrl: boolean;
  venueTag: boolean;
  frontSubline: boolean;
  flipArrow: boolean;
  backNotice: boolean;
  receiverSection: boolean;
  senderSection: boolean;
  ageBox: boolean;
  safetyBox: boolean;
  footerNote: boolean;
}

export interface FlyerVisibility {
  accentBar: boolean;
  brandIcon: boolean;
  venueLine: boolean;
  subline: boolean;
  qr: boolean;
  qrCaption: boolean;
  howItWorksLabel: boolean;
  steps: boolean;
  safetyLine: boolean;
  starterCard: boolean;
}

export interface CardRectMm {
  col: number;
  row: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Brand pastel accent strip matching `public/icon.svg`
 * (cyan, sky blue, mint green, playful rose).
 */
export const BRAND_PASTEL_ACCENTS = [
  "#67e8f9",
  "#93c5fd",
  "#6ee7b7",
  "#fda4af",
] as const;

export const PRINT_GEOMETRY = {
  A4_WIDTH_MM: 210,
  A4_HEIGHT_MM: 297,

  // Mini Tarot proportions (45 × 75 mm)
  CARD_W_MM: 45,
  CARD_H_MM: 75,

  // Top 45 × 45 mm DropCode square (pure white substrate)
  MARKER_ZONE_MM: 45,
  // Dedicated pure-white buffer below the 45 mm marker zone before front copy starts
  QUIET_BUFFER_MM: 5.5,
  FRONT_FOOTER_Y_MM: 50.5,
  FRONT_FOOTER_H_MM: 24.5,

  // DrawCode corner marker ratios (matches DrawCodeSlipFrame & @dropnote/vision-core)
  MARKER_DIAM_RATIO: 0.092, // 4.14 mm
  MARKER_INSET_RATIO: 0.05, // 2.25 mm from edge
  DONUT_INNER_RATIO: 0.46, // 1.904 mm inner hole
  DRAW_BOX_INSET_RATIO: 0.225, // 10.125 mm inset

  // Duplex A4 grid: 4 cols × 3 rows = 12 Mini Tarot cards/page with symmetric margins
  DUPLEX_COLS: 4,
  DUPLEX_ROWS: 3,
  DUPLEX_PER_PAGE: 12,
  DUPLEX_GAP_X_MM: 4, // 4 mm horizontal gutter between cards in each line
  DUPLEX_GAP_Y_MM: 8, // 8 mm vertical gutter between rows
  DUPLEX_GRID_W_MM: 192, // 4 * 45 + 3 * 4
  DUPLEX_GRID_H_MM: 241, // 3 * 75 + 2 * 8
  DUPLEX_LEFT_MM: 9, // (210 - 192) / 2 === right margin (9 mm)
  DUPLEX_TOP_MM: 28, // (297 - 241) / 2 === bottom margin (28 mm)

  // Foldable strips: 90 × 75 mm in 2 cols × 3 rows = 6 cards/page with symmetric margins
  FOLD_COLS: 2,
  FOLD_ROWS: 3,
  FOLD_PER_PAGE: 6,
  FOLD_W_MM: 90,
  FOLD_H_MM: 75,
  FOLD_GAP_X_MM: 8,
  FOLD_GAP_Y_MM: 8,
  FOLD_GRID_W_MM: 188, // 2 * 90 + 8
  FOLD_GRID_H_MM: 241, // 3 * 75 + 2 * 8
  FOLD_LEFT_MM: 11, // (210 - 188) / 2 === right margin (11 mm)
  FOLD_TOP_MM: 28, // (297 - 241) / 2 === bottom margin (28 mm)

  // Exterior corner crop / cutting line geometry (fits inside 4 mm X gutter without overlap)
  CROP_OFFSET_MM: 0.6,
  CROP_LENGTH_MM: 1.3,
} as const;

export const DEFAULT_DROPNOTE_ORIGIN =
  printKitDefaults.defaultWebsiteUrl || "https://dropnote.ch";

export function clampFrontQrSizeMm(sizeMm: number): number {
  if (!Number.isFinite(sizeMm)) return FRONT_QR_DEFAULT_MM;
  const clamped = Math.min(FRONT_QR_MAX_MM, Math.max(FRONT_QR_MIN_MM, sizeMm));
  return Math.round(clamped * 2) / 2;
}

export function normalizeWebsiteUrl(
  raw: string,
  fallback = DEFAULT_DROPNOTE_ORIGIN,
): string {
  const trimmed = raw.trim();
  if (!trimmed) return fallback;
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return fallback;
    }
    if (!parsed.hostname) return fallback;
    const serialized = parsed.toString();
    return parsed.pathname === "/" && !parsed.search && !parsed.hash
      ? serialized.replace(/\/+$/, "")
      : serialized;
  } catch {
    return fallback;
  }
}

export function isValidWebsiteUrl(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) return false;
  const withScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)
    ? trimmed
    : `https://${trimmed}`;
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
      return false;
    }
    const host = parsed.hostname;
    return Boolean(host) && (host === "localhost" || host.includes("."));
  } catch {
    return false;
  }
}

export function normalizeHostLabel(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, "");
  return trimmed.replace(/^https?:\/\//i, "") || "dropnote.ch";
}

export function formatTemplate(
  template: string,
  vars: Record<string, string | number>,
): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) =>
    Object.prototype.hasOwnProperty.call(vars, key) ? String(vars[key]) : match,
  );
}

export function parseStepLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

export function parseChatIdCells(value: string): string[] {
  const chars = value.trim().replace(/\s+/g, "").toUpperCase().slice(0, CHAT_ID_LENGTH).split("");
  return Array.from({ length: CHAT_ID_LENGTH }, (_, idx) => chars[idx] ?? "");
}

export function createDefaultCardVisibility(): CardVisibility {
  return {
    brandIcon: true,
    accentBar: true,
    centerHint: true,
    cardNumbers: true,
    cutBorder: true,
    cropMarks: true,
    sheetHeader: true,
    edgeTrimTicks: true,
    frontChatIdBox: true,
    frontQr: true,
    frontQrCaption: true,
    frontHeadline: true,
    hostUrl: true,
    venueTag: true,
    frontSubline: true,
    flipArrow: true,
    backNotice: true,
    receiverSection: true,
    senderSection: true,
    ageBox: true,
    safetyBox: true,
    footerNote: true,
  };
}

export function createDefaultFlyerVisibility(): FlyerVisibility {
  return {
    accentBar: true,
    brandIcon: true,
    venueLine: true,
    subline: true,
    qr: true,
    qrCaption: true,
    howItWorksLabel: true,
    steps: true,
    safetyLine: true,
    starterCard: true,
  };
}

export function createDefaultSheetCopy(locale: PrintLocale = "en"): SheetCopy {
  const loc = printKitDefaults.locales[locale] ?? printKitDefaults.locales.en;
  return { ...loc.sheet };
}

export function createDefaultCardCopy(
  hostLabel = "dropnote.ch",
  venueTag = "",
  locale: PrintLocale = "en",
): DropCodeCardCopy {
  const loc = printKitDefaults.locales[locale] ?? printKitDefaults.locales.en;
  const tpl = loc.card;
  const vars = { host: hostLabel };
  return {
    frontHeadline: formatTemplate(tpl.frontHeadline, vars),
    frontSubline: formatTemplate(tpl.frontSubline, vars),
    venueTag: venueTag || tpl.venueTag,
    frontChatIdLabel: formatTemplate(tpl.frontChatIdLabel, vars),
    frontChatIdValue: tpl.frontChatIdValue,
    frontQrCaption: formatTemplate(tpl.frontQrCaption, vars),
    backNotice: formatTemplate(tpl.backNotice, vars),
    receiverHeading: formatTemplate(tpl.receiverHeading, vars),
    receiverBody: formatTemplate(tpl.receiverBody, vars),
    senderHeading: formatTemplate(tpl.senderHeading, vars),
    senderBody: formatTemplate(tpl.senderBody, vars),
    ageHeading: formatTemplate(tpl.ageHeading, vars),
    ageBody: formatTemplate(tpl.ageBody, vars),
    safetyHeading: formatTemplate(tpl.safetyHeading, vars),
    safetyBody: formatTemplate(tpl.safetyBody, vars),
    footerNote: formatTemplate(tpl.footerNote, vars),
  };
}

export function createDefaultFlyerCopy(
  hostLabel = "dropnote.ch",
  venueLine = "",
  locale: PrintLocale = "en",
): FlyerCopy {
  const loc = printKitDefaults.locales[locale] ?? printKitDefaults.locales.en;
  const tpl = loc.flyer;
  const vars = { host: hostLabel };
  return {
    headline: formatTemplate(tpl.headline, vars),
    subline: formatTemplate(tpl.subline, vars),
    venueLine: venueLine || tpl.venueLine,
    qrCaption: formatTemplate(tpl.qrCaption, vars),
    howItWorksLabel: formatTemplate(tpl.howItWorksLabel, vars),
    step1Title: formatTemplate(tpl.step1Title, vars),
    step1Body: formatTemplate(tpl.step1Body, vars),
    step2Title: formatTemplate(tpl.step2Title, vars),
    step2Body: formatTemplate(tpl.step2Body, vars),
    step3Title: formatTemplate(tpl.step3Title, vars),
    step3Body: formatTemplate(tpl.step3Body, vars),
    safetyLine: formatTemplate(tpl.safetyLine, vars),
    starterCardLabel: formatTemplate(tpl.starterCardLabel, vars),
    starterCardHint: formatTemplate(tpl.starterCardHint, vars),
    footerTagline: formatTemplate(tpl.footerTagline, vars),
  };
}

export function chunkArray<T>(items: T[], size: number): T[][] {
  if (size <= 0) return [];
  const pages: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    pages.push(items.slice(i, i + size));
  }
  return pages;
}

/**
 * Mirrors each row horizontally (`[c0, c1, c2] -> [c2, c1, c0]`)
 * so flipping an A4 sheet along its long edge aligns each card's Back directly
 * behind its matching Front DropCode card.
 */
export function mirrorRowsForDuplex<T>(
  items: T[],
  cols: number = PRINT_GEOMETRY.DUPLEX_COLS,
): (T | null)[] {
  const out: (T | null)[] = [];
  for (let i = 0; i < items.length; i += cols) {
    const row: (T | null)[] = [];
    for (let c = 0; c < cols; c++) {
      row.push(items[i + c] ?? null);
    }
    row.reverse();
    out.push(...row);
  }
  return out;
}

/**
 * Canonical 1:1 millimeter rectangles for a full 4x3 Mini Tarot duplex A4 page
 * (`DUPLEX_LEFT_MM = 9`, `DUPLEX_TOP_MM = 28`, symmetric on all 4 A4 edges).
 */
export function getDuplexCardRects(
  count: number = PRINT_GEOMETRY.DUPLEX_PER_PAGE,
): CardRectMm[] {
  const rects: CardRectMm[] = [];
  const capped = Math.min(count, PRINT_GEOMETRY.DUPLEX_PER_PAGE);
  for (let pos = 0; pos < capped; pos++) {
    const col = pos % PRINT_GEOMETRY.DUPLEX_COLS;
    const row = Math.floor(pos / PRINT_GEOMETRY.DUPLEX_COLS);
    rects.push({
      col,
      row,
      x:
        PRINT_GEOMETRY.DUPLEX_LEFT_MM +
        col * (PRINT_GEOMETRY.CARD_W_MM + PRINT_GEOMETRY.DUPLEX_GAP_X_MM),
      y:
        PRINT_GEOMETRY.DUPLEX_TOP_MM +
        row * (PRINT_GEOMETRY.CARD_H_MM + PRINT_GEOMETRY.DUPLEX_GAP_Y_MM),
      w: PRINT_GEOMETRY.CARD_W_MM,
      h: PRINT_GEOMETRY.CARD_H_MM,
    });
  }
  return rects;
}

/**
 * Canonical 1:1 millimeter rectangles for a full 2x3 Foldable Mini Tarot A4 page.
 */
export function getFoldableStripRects(
  count: number = PRINT_GEOMETRY.FOLD_PER_PAGE,
): CardRectMm[] {
  const rects: CardRectMm[] = [];
  const capped = Math.min(count, PRINT_GEOMETRY.FOLD_PER_PAGE);
  for (let pos = 0; pos < capped; pos++) {
    const col = pos % PRINT_GEOMETRY.FOLD_COLS;
    const row = Math.floor(pos / PRINT_GEOMETRY.FOLD_COLS);
    rects.push({
      col,
      row,
      x:
        PRINT_GEOMETRY.FOLD_LEFT_MM +
        col * (PRINT_GEOMETRY.FOLD_W_MM + PRINT_GEOMETRY.FOLD_GAP_X_MM),
      y:
        PRINT_GEOMETRY.FOLD_TOP_MM +
        row * (PRINT_GEOMETRY.FOLD_H_MM + PRINT_GEOMETRY.FOLD_GAP_Y_MM),
      w: PRINT_GEOMETRY.FOLD_W_MM,
      h: PRINT_GEOMETRY.FOLD_H_MM,
    });
  }
  return rects;
}

/**
 * Sheet-edge trim line coordinates (X and Y positions of every cut boundary across A4).
 */
export function getDuplexCutLines(): {
  verticalCuts: number[];
  horizontalCuts: number[];
} {
  const verticalCuts: number[] = [];
  for (let c = 0; c < PRINT_GEOMETRY.DUPLEX_COLS; c++) {
    const left =
      PRINT_GEOMETRY.DUPLEX_LEFT_MM +
      c * (PRINT_GEOMETRY.CARD_W_MM + PRINT_GEOMETRY.DUPLEX_GAP_X_MM);
    verticalCuts.push(left, left + PRINT_GEOMETRY.CARD_W_MM);
  }
  const horizontalCuts: number[] = [];
  for (let r = 0; r < PRINT_GEOMETRY.DUPLEX_ROWS; r++) {
    const top =
      PRINT_GEOMETRY.DUPLEX_TOP_MM +
      r * (PRINT_GEOMETRY.CARD_H_MM + PRINT_GEOMETRY.DUPLEX_GAP_Y_MM);
    horizontalCuts.push(top, top + PRINT_GEOMETRY.CARD_H_MM);
  }
  return { verticalCuts, horizontalCuts };
}

export function getFoldableCutLines(): {
  verticalCuts: number[];
  horizontalCuts: number[];
} {
  const verticalCuts: number[] = [];
  for (let c = 0; c < PRINT_GEOMETRY.FOLD_COLS; c++) {
    const left =
      PRINT_GEOMETRY.FOLD_LEFT_MM +
      c * (PRINT_GEOMETRY.FOLD_W_MM + PRINT_GEOMETRY.FOLD_GAP_X_MM);
    verticalCuts.push(left, left + PRINT_GEOMETRY.FOLD_W_MM);
  }
  const horizontalCuts: number[] = [];
  for (let r = 0; r < PRINT_GEOMETRY.FOLD_ROWS; r++) {
    const top =
      PRINT_GEOMETRY.FOLD_TOP_MM +
      r * (PRINT_GEOMETRY.FOLD_H_MM + PRINT_GEOMETRY.FOLD_GAP_Y_MM);
    horizontalCuts.push(top, top + PRINT_GEOMETRY.FOLD_H_MM);
  }
  return { verticalCuts, horizontalCuts };
}
