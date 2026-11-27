import { describe, expect, it } from "vitest";
import {
  PRINT_GEOMETRY,
  chunkArray,
  createDefaultCardCopy,
  createDefaultFlyerCopy,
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

  it("fits duplex and foldable grids cleanly inside A4 portrait with >= 10 mm side margins", () => {
    expect(PRINT_GEOMETRY.DUPLEX_LEFT_MM).toBeGreaterThanOrEqual(10);
    expect(
      PRINT_GEOMETRY.DUPLEX_LEFT_MM * 2 + PRINT_GEOMETRY.DUPLEX_GRID_W_MM,
    ).toBe(PRINT_GEOMETRY.A4_WIDTH_MM);

    const duplexBottom =
      PRINT_GEOMETRY.DUPLEX_TOP_MM +
      PRINT_GEOMETRY.DUPLEX_ROWS * PRINT_GEOMETRY.CARD_H_MM +
      (PRINT_GEOMETRY.DUPLEX_ROWS - 1) * PRINT_GEOMETRY.DUPLEX_GAP_Y_MM;
    expect(duplexBottom).toBeLessThanOrEqual(PRINT_GEOMETRY.A4_HEIGHT_MM - 10);

    expect(PRINT_GEOMETRY.FOLD_LEFT_MM).toBeGreaterThanOrEqual(10);
    expect(
      PRINT_GEOMETRY.FOLD_LEFT_MM * 2 + PRINT_GEOMETRY.FOLD_GRID_W_MM,
    ).toBe(PRINT_GEOMETRY.A4_WIDTH_MM);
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
