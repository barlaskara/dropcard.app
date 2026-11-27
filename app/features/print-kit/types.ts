export type PrintTab = "cards" | "flyer";

export type CardSideMode = "both" | "foldable" | "front" | "back";

/**
 * - `"ink-saver"`: Crisp white card surfaces (optimal OpenCV contrast) with lightweight
 *   logo pastel accents from `public/icon.svg`.
 * - `"monochrome"`: Pure black & white ink-saver mode for monochrome printers.
 */
export type CardColorMode = "ink-saver" | "monochrome";

export interface DropCodeCardCopy {
  frontHeadline: string;
  frontSubline: string;
  venueTag: string;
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
  step1Title: string;
  step1Body: string;
  step2Title: string;
  step2Body: string;
  step3Title: string;
  step3Body: string;
  safetyLine: string;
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

export const DEFAULT_DROPNOTE_ORIGIN = "https://dropnote.ch";

export function normalizeHostLabel(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, "");
  return trimmed.replace(/^https?:\/\//i, "") || "dropnote.ch";
}

export function parseStepLines(text: string): string[] {
  return text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[-*•]\s*/, "").trim())
    .filter(Boolean);
}

export function createDefaultCardCopy(
  hostLabel = "dropnote.ch",
  venueTag = "",
): DropCodeCardCopy {
  return {
    frontHeadline: "Draw. Drop. Connect...",
    frontSubline:
      "Drawn? You got a Note. Blank square in center? Drop one! Flip for guide",
    venueTag,
    backNotice: "Read this entire guide and safety info first!",
    receiverHeading: "1. Drawn inside? You got a Note!",
    receiverBody: [
      `Open ${hostLabel} & tap Scan.`,
      "Aim camera at the drawing to read the Note & reply (if you want).",
    ].join("\n"),
    senderHeading: "2. Blank card? Drop a Note",
    senderBody: [
      "Draw a shape or your art piece in the middle of the 4 markers with a dark pen.",
      `Capture it on ${hostLabel} & write your secret Note.`,
      "Leave or hand the card to someone so they can scan and reply.",
    ].join("\n"),
    ageHeading: "Age 18 & Above",
    ageBody: `You must be 18 years old or above to use ${hostLabel}.`,
    safetyHeading: "Your Safety First",
    safetyBody:
      "Taking part is always optional. If you feel uncomfortable, don't engage. Discard the card or leave/report the chat.",
    footerNote: `More info & Help: ${hostLabel}/about`,
  };
}

export function createDefaultFlyerCopy(
  hostLabel = "dropnote.ch",
  venueLine = "",
): FlyerCopy {
  return {
    headline: "Leave a real-world Note. Spark a 48-hour chat.",
    subline:
      "An analog-first social icebreaker for cafés, events, campuses, and gatherings. No app download, no public profile, no endless feed — just real people in the same room.",
    venueLine,
    step1Title: "01 · Blank or Drawn?",
    step1Body:
      "If the box is blank, draw a shape or art in the middle of the 4 markers with a dark pen. Already drawn? Someone left you a Note!",
    step2Title: "02 · Drop or Scan",
    step2Body: `Open ${hostLabel} in your browser (no app needed) to capture a new DropCode Note or scan one you received.`,
    step3Title: "03 · 48-Hour Chat",
    step3Body: `Hand the card to someone nearby. Scanning opens a private 48h text chat — learn more anytime at ${hostLabel}/about.`,
    safetyLine: `You must be 18 years old and above to use ${hostLabel}. No obligation to scan or reply — if you don't trust who gave you a card or don't feel safe, throw it away or leave the chat anytime.`,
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
 * Canonical 1:1 millimeter rectangles for a full 3x3 Mini Tarot duplex A4 page
 * (`DUPLEX_LEFT_MM = 27.5`, `DUPLEX_TOP_MM = 28`, symmetric on all 4 A4 edges).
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
