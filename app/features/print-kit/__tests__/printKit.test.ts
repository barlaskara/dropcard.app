import { describe, expect, it } from "vitest";
import {
  PRINT_GEOMETRY,
  chunkArray,
  createDefaultCardCopy,
  createDefaultFlyerCopy,
  getDuplexCardRects,
  getDuplexCutLines,
  getFoldableCutLines,
  getFoldableStripRects,
  mirrorRowsForDuplex,
  normalizeHostLabel,
} from "../types";

describe("print-kit geometry and layout helpers", () => {
  it("keeps Mini Tarot proportions and quiet buffer exact", () => {
    expect(PRINT_GEOMETRY.CARD_W_MM).toBe(45);
    expect(PRINT_GEOMETRY.CARD_H_MM).toBe(75);
    expect(
      PRINT_GEOMETRY.MARKER_ZONE_MM +
        PRINT_GEOMETRY.QUIET_BUFFER_MM +
        PRINT_GEOMETRY.FRONT_FOOTER_H_MM,
    ).toBeCloseTo(PRINT_GEOMETRY.CARD_H_MM, 5);
    expect(PRINT_GEOMETRY.QUIET_BUFFER_MM).toBeGreaterThanOrEqual(5);
  });

  it("keeps symmetric A4 outer margins and clean card gutters for 12-card 1:1 duplex fitting", () => {
    expect(PRINT_GEOMETRY.DUPLEX_PER_PAGE).toBe(12);
    expect(PRINT_GEOMETRY.DUPLEX_COLS).toBe(4);
    expect(PRINT_GEOMETRY.DUPLEX_ROWS).toBe(3);

    // Duplex left margin === right margin (9 mm)
    const duplexRightMargin =
      PRINT_GEOMETRY.A4_WIDTH_MM -
      (PRINT_GEOMETRY.DUPLEX_LEFT_MM + PRINT_GEOMETRY.DUPLEX_GRID_W_MM);
    expect(duplexRightMargin).toBeCloseTo(PRINT_GEOMETRY.DUPLEX_LEFT_MM, 5);
    expect(PRINT_GEOMETRY.DUPLEX_LEFT_MM).toBe(9);

    // Duplex top margin === bottom margin (28 mm)
    const duplexBottomMargin =
      PRINT_GEOMETRY.A4_HEIGHT_MM -
      (PRINT_GEOMETRY.DUPLEX_TOP_MM + PRINT_GEOMETRY.DUPLEX_GRID_H_MM);
    expect(duplexBottomMargin).toBeCloseTo(PRINT_GEOMETRY.DUPLEX_TOP_MM, 5);
    expect(PRINT_GEOMETRY.DUPLEX_TOP_MM).toBe(28);

    // Non-zero horizontal & vertical gutters between cards in every row/column
    expect(PRINT_GEOMETRY.DUPLEX_GAP_X_MM).toBeGreaterThanOrEqual(4);
    expect(PRINT_GEOMETRY.DUPLEX_GAP_Y_MM).toBeGreaterThanOrEqual(8);
    expect(PRINT_GEOMETRY.FOLD_GAP_X_MM).toBeGreaterThanOrEqual(6);
    expect(PRINT_GEOMETRY.FOLD_GAP_Y_MM).toBeGreaterThanOrEqual(8);

    // Horizontal crop marks never collide across the center of the 4 mm X gutter
    expect(
      PRINT_GEOMETRY.CROP_OFFSET_MM + PRINT_GEOMETRY.CROP_LENGTH_MM,
    ).toBeLessThan(PRINT_GEOMETRY.DUPLEX_GAP_X_MM / 2);

    // Foldable left margin === right margin & top === bottom
    const foldRightMargin =
      PRINT_GEOMETRY.A4_WIDTH_MM -
      (PRINT_GEOMETRY.FOLD_LEFT_MM + PRINT_GEOMETRY.FOLD_GRID_W_MM);
    expect(foldRightMargin).toBeCloseTo(PRINT_GEOMETRY.FOLD_LEFT_MM, 5);

    const foldBottomMargin =
      PRINT_GEOMETRY.A4_HEIGHT_MM -
      (PRINT_GEOMETRY.FOLD_TOP_MM + PRINT_GEOMETRY.FOLD_GRID_H_MM);
    expect(foldBottomMargin).toBeCloseTo(PRINT_GEOMETRY.FOLD_TOP_MM, 5);
  });

  it("aligns Front and Back rectangles 1-to-1 on long-edge duplex flip across all 12 slots", () => {
    const rects = getDuplexCardRects(12);
    expect(rects).toHaveLength(12);

    for (let row = 0; row < 3; row++) {
      for (let col = 0; col < 4; col++) {
        const frontRect = rects[row * 4 + col]!;
        const mirroredCol = 3 - col;
        const backRect = rects[row * 4 + mirroredCol]!;

        // Flipping sheet horizontally across A4_WIDTH_MM lands Front right onto Back
        const flippedFrontRightEdge =
          PRINT_GEOMETRY.A4_WIDTH_MM - (frontRect.x + frontRect.w);
        expect(flippedFrontRightEdge).toBeCloseTo(backRect.x, 4);
        expect(frontRect.y).toBeCloseTo(backRect.y, 4);
      }
    }

    const { verticalCuts, horizontalCuts } = getDuplexCutLines();
    expect(verticalCuts).toHaveLength(8);
    expect(horizontalCuts).toHaveLength(6);

    const foldRects = getFoldableStripRects(6);
    expect(foldRects).toHaveLength(6);
    const foldCuts = getFoldableCutLines();
    expect(foldCuts.verticalCuts).toHaveLength(4);
    expect(foldCuts.horizontalCuts).toHaveLength(6);
  });

  it("mirrors 4-column rows horizontally for long-edge duplex flip", () => {
    expect(mirrorRowsForDuplex([0, 1, 2, 3, 4, 5], 4)).toEqual([
      3,
      2,
      1,
      0,
      null,
      null,
      5,
      4,
    ]);
  });

  it("chunks items cleanly into pages", () => {
    expect(chunkArray([0, 1, 2, 3, 4, 5, 6], 6)).toEqual([
      [0, 1, 2, 3, 4, 5],
      [6],
    ]);
    expect(chunkArray([1, 2], 0)).toEqual([]);
  });

  it("normalizes host labels cleanly", () => {
    expect(normalizeHostLabel("https://dropnote.ch/")).toBe("dropnote.ch");
    expect(normalizeHostLabel("http://localhost:3000/")).toBe("localhost:3000");
    expect(normalizeHostLabel("")).toBe("dropnote.ch");
  });

  it("produces default copy aligned with DropNote safety and DropCode terminology", () => {
    const card = createDefaultCardCopy("dropnote.ch", "Patio Coffee");
    expect(card.frontHeadline).toBe("You got a Note!");
    expect(card.venueTag).toBe("Patio Coffee");
    expect(card.senderBody).toContain("middle of the 4 markers");
    expect(card.safetyBody.startsWith("18+")).toBe(true);
    expect(card.safetyBody.toLowerCase()).toContain(
      "throw it away or leave the chat",
    );

    const flyer = createDefaultFlyerCopy("dropnote.ch", "Campus Fest");
    expect(flyer.venueLine).toBe("Campus Fest");
    expect(flyer.step1Body).toContain("middle of the 4 markers");
    expect(flyer.safetyLine.startsWith("18+")).toBe(true);
    expect(flyer.safetyLine.toLowerCase()).toContain(
      "throw it away or leave the chat",
    );
  });
});
