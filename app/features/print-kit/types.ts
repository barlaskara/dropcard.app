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
  receiverHeading: string;
  receiverBody: string;
  senderHeading: string;
  senderBody: string;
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

  // Duplex A4 grid: 4 cols × 3 rows = 12 Mini Tarot cards/page
  DUPLEX_COLS: 4,
  DUPLEX_ROWS: 3,
  DUPLEX_PER_PAGE: 12,
  DUPLEX_GAP_X_MM: 3,
  DUPLEX_GAP_Y_MM: 5,
  DUPLEX_GRID_W_MM: 189, // 4 * 45 + 3 * 3
  DUPLEX_LEFT_MM: 10.5, // (210 - 189) / 2
  DUPLEX_TOP_MM: 24,

  // Foldable strips: 90 × 75 mm in 2 cols × 3 rows = 6 cards/page
  FOLD_COLS: 2,
  FOLD_ROWS: 3,
  FOLD_PER_PAGE: 6,
  FOLD_W_MM: 90,
  FOLD_H_MM: 75,
  FOLD_GAP_X_MM: 6,
  FOLD_GAP_Y_MM: 5,
  FOLD_GRID_W_MM: 186, // 2 * 90 + 6
  FOLD_LEFT_MM: 12, // (210 - 186) / 2
  FOLD_TOP_MM: 24,
} as const;

export const DEFAULT_DROPNOTE_ORIGIN = "https://dropnote.ch";

export function normalizeHostLabel(origin: string): string {
  const trimmed = origin.trim().replace(/\/+$/, "");
  return trimmed.replace(/^https?:\/\//i, "") || "dropnote.ch";
}

export function createDefaultCardCopy(
  hostLabel = "dropnote.ch",
  venueTag = "",
): DropCodeCardCopy {
  return {
    frontHeadline: "You got a Note!",
    frontSubline: "Scan front · Guide on back",
    venueTag,
    receiverHeading: "1. Got this Note?",
    receiverBody: `Open ${hostLabel} in your browser (no app needed), tap Scan, and point at the front drawing to read & reply.`,
    senderHeading: "2. Drop your own Note",
    senderBody: `Draw a shape or art in the middle of the 4 markers with a dark pen. Capture it on ${hostLabel}, write your Note, and pass it along.`,
    safetyHeading: "18+ Only · Your Choice",
    safetyBody:
      "18+ only. No obligation — if you don't trust who gave you this or don't feel safe, throw it away or leave the chat anytime.",
    footerNote: "Keep ○ donut top-left · 48h private text chat",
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
    step1Title: "01 · Draw",
    step1Body:
      "Draw a unique shape or art in the middle of the 4 markers on a DropCode card with a dark pen.",
    step2Title: "02 · Drop",
    step2Body: `Open ${hostLabel}, capture your drawing, and attach your Note. The 48-hour chat clock starts when you drop it.`,
    step3Title: "03 · Hand Over",
    step3Body: `Give or leave the card for someone nearby. They scan it on ${hostLabel} to open a private 48h text chat.`,
    safetyLine:
      "18+ only. No obligation to scan or reply — if you don't trust who gave you a card or don't feel safe, throw it away or leave the chat anytime.",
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
 * Mirrors each row horizontally (`[c0, c1, c2, c3] -> [c3, c2, c1, c0]`)
 * so flipping an A4 sheet along its long edge aligns each card's Back directly
 * behind its matching Front DropCode square.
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
