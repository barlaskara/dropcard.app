import { describe, expect, it } from "vitest";
import {
  FRONT_QR_DEFAULT_MM,
  FRONT_QR_MAX_MM,
  FRONT_QR_MIN_MM,
  PRINT_GEOMETRY,
  chunkArray,
  clampFrontQrSizeMm,
  createDefaultCardCopy,
  createDefaultFlyerCopy,
  createDefaultSheetCopy,
  formatTemplate,
  getDuplexCardRects,
  getDuplexCutLines,
  getFoldableCutLines,
  getFoldableStripRects,
  isValidWebsiteUrl,
  mirrorRowsForDuplex,
  normalizeHostLabel,
  normalizeWebsiteUrl,
  parseChatIdCells,
  parseStepLines,
} from "../types";
import {
  applyDefaultsPreservingCustom,
  createDefaultPrintKitConfig,
  parsePrintKitConfig,
  serializePrintKitConfig,
} from "../config";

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

    const duplexRightMargin =
      PRINT_GEOMETRY.A4_WIDTH_MM -
      (PRINT_GEOMETRY.DUPLEX_LEFT_MM + PRINT_GEOMETRY.DUPLEX_GRID_W_MM);
    expect(duplexRightMargin).toBeCloseTo(PRINT_GEOMETRY.DUPLEX_LEFT_MM, 5);
    expect(PRINT_GEOMETRY.DUPLEX_LEFT_MM).toBe(9);

    const duplexBottomMargin =
      PRINT_GEOMETRY.A4_HEIGHT_MM -
      (PRINT_GEOMETRY.DUPLEX_TOP_MM + PRINT_GEOMETRY.DUPLEX_GRID_H_MM);
    expect(duplexBottomMargin).toBeCloseTo(PRINT_GEOMETRY.DUPLEX_TOP_MM, 5);
    expect(PRINT_GEOMETRY.DUPLEX_TOP_MM).toBe(28);

    expect(PRINT_GEOMETRY.DUPLEX_GAP_X_MM).toBeGreaterThanOrEqual(4);
    expect(PRINT_GEOMETRY.DUPLEX_GAP_Y_MM).toBeGreaterThanOrEqual(8);
    expect(PRINT_GEOMETRY.FOLD_GAP_X_MM).toBeGreaterThanOrEqual(6);
    expect(PRINT_GEOMETRY.FOLD_GAP_Y_MM).toBeGreaterThanOrEqual(8);

    expect(
      PRINT_GEOMETRY.CROP_OFFSET_MM + PRINT_GEOMETRY.CROP_LENGTH_MM,
    ).toBeLessThan(PRINT_GEOMETRY.DUPLEX_GAP_X_MM / 2);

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

  it("parses multi-line step instructions into trimmed step bullets", () => {
    expect(
      parseStepLines("- First step\n\n • Second step \nThird step"),
    ).toEqual(["First step", "Second step", "Third step"]);
  });

  it("normalizes host labels and custom website URLs safely", () => {
    expect(normalizeHostLabel("https://dropnote.ch/")).toBe("dropnote.ch");
    expect(normalizeHostLabel("http://localhost:3000/")).toBe("localhost:3000");
    expect(normalizeHostLabel("")).toBe("dropnote.ch");

    expect(normalizeWebsiteUrl("dropnote.ch")).toBe("https://dropnote.ch");
    expect(normalizeWebsiteUrl("https://cafe.ch/drop")).toBe("https://cafe.ch/drop");
    expect(normalizeWebsiteUrl("javascript:alert(1)")).toBe("https://dropnote.ch");
    expect(normalizeWebsiteUrl("   ")).toBe("https://dropnote.ch");

    expect(isValidWebsiteUrl("dropnote.ch")).toBe(true);
    expect(isValidWebsiteUrl("http://localhost:3000")).toBe(true);
    expect(isValidWebsiteUrl("javascript:alert(1)")).toBe(false);
    expect(isValidWebsiteUrl("")).toBe(false);
  });

  it("clamps and rounds front QR size to 0.5 mm increments", () => {
    expect(clampFrontQrSizeMm(4)).toBe(FRONT_QR_MIN_MM);
    expect(clampFrontQrSizeMm(25)).toBe(FRONT_QR_MAX_MM);
    expect(clampFrontQrSizeMm(11.3)).toBe(11.5);
    expect(clampFrontQrSizeMm(Number.NaN)).toBe(FRONT_QR_DEFAULT_MM);
  });

  it("loads English and German JSON defaults without 18+ shorthand and interpolates host", () => {
    const cardEn = createDefaultCardCopy("dropnote.ch", "Patio Coffee", "en");
    expect(cardEn.frontHeadline).toBe("Draw. Drop. Connect...");
    expect(cardEn.frontSubline).toContain("You got a Note");
    expect(cardEn.frontSubline).toContain("Blank square in center?");
    expect(cardEn.frontQrCaption).toBe("Open site");
    expect(cardEn.frontChatIdLabel).toBe("Chat ID");
    expect(cardEn.frontChatIdValue).toBe("");
    expect(cardEn.backNotice).toBe("Read this entire guide and safety info first!");
    expect(cardEn.receiverHeading).toContain("You got a Note");
    expect(cardEn.senderHeading).toContain("Blank card?");
    expect(parseStepLines(cardEn.receiverBody).length).toBeGreaterThanOrEqual(2);
    expect(parseStepLines(cardEn.senderBody).length).toBeGreaterThanOrEqual(3);
    expect(cardEn.senderBody).toContain("middle of the 4 markers");
    expect(cardEn.ageHeading).toBe("Age 18 & Above");
    expect(cardEn.ageBody).toContain("18 years old");
    expect(cardEn.safetyHeading).toBe("Your Safety First");
    expect(cardEn.safetyBody).toContain("Discard the card or leave/report the chat");
    expect(cardEn.footerNote).toContain("dropnote.ch/about");
    expect(cardEn.venueTag).toBe("Patio Coffee");

    const allCardEn = Object.values(cardEn).join(" ");
    expect(allCardEn).not.toMatch(/18\+|\+18/);

    const flyerEn = createDefaultFlyerCopy("dropnote.ch", "Campus Fest", "en");
    const allFlyerEn = Object.values(flyerEn).join(" ");
    expect(allFlyerEn).not.toMatch(/18\+|\+18/);
    expect(flyerEn.venueLine).toBe("Campus Fest");
    expect(flyerEn.step1Body).toContain("middle of the 4 markers");
    expect(flyerEn.step3Body).toContain("dropnote.ch/about");
    expect(flyerEn.safetyLine).toContain("18 years old");
    expect(flyerEn.safetyLine.toLowerCase()).toContain(
      "throw it away or leave the chat",
    );

    const cardDe = createDefaultCardCopy("mein-cafe.ch", "Kaffeebar", "de");
    expect(cardDe.frontHeadline).toBe("Draw. Drop. Connect...");
    expect(cardDe.frontQrCaption).toBe("Zur Seite");
    expect(cardDe.frontChatIdLabel).toBe("Chat-ID");
    expect(cardDe.frontChatIdValue).toBe("");
    expect(cardDe.receiverBody).toContain("mein-cafe.ch");
    expect(cardDe.ageBody).toContain("mindestens 18 Jahre alt");
    expect(cardDe.footerNote).toContain("mein-cafe.ch/about");
    expect(Object.values(cardDe).join(" ")).not.toMatch(/18\+|\+18/);

    const flyerDe = createDefaultFlyerCopy("mein-cafe.ch", "Kaffeebar", "de");
    expect(flyerDe.howItWorksLabel).toContain("mein-cafe.ch");
    expect(flyerDe.safetyLine).toContain("mindestens 18 Jahre alt");
    expect(Object.values(flyerDe).join(" ")).not.toMatch(/18\+|\+18/);

    const sheetDe = createDefaultSheetCopy("de");
    expect(
      formatTemplate(sheetDe.foldableTitle, { count: 6, pageSuffix: "" }),
    ).toContain("Karten");
  });

  it("serializes, parses, and merges Print Kit JSON configs safely", () => {
    const base = createDefaultPrintKitConfig({ locale: "de" });
    base.originMode = "custom";
    base.customWebsiteUrl = "https://cafe.dropnote.ch/welcome";
    base.frontQrSizeMm = 13.5;
    base.textScale = "large";
    base.cardVisibility.cropMarks = false;
    base.cardVisibility.frontQr = true;
    base.cardCopy.frontHeadline = "Eigener Titel";

    const json = serializePrintKitConfig(base);
    const parsed = parsePrintKitConfig(json);
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.locale).toBe("de");
      expect(parsed.config.originMode).toBe("custom");
      expect(parsed.config.customWebsiteUrl).toBe("https://cafe.dropnote.ch/welcome");
      expect(parsed.config.frontQrSizeMm).toBe(13.5);
      expect(parsed.config.textScale).toBe("large");
      expect(parsed.config.cardVisibility.cropMarks).toBe(false);
      expect(parsed.config.cardCopy.frontHeadline).toBe("Eigener Titel");
    }

    const partial = parsePrintKitConfig({ locale: "de", frontQrSizeMm: 99, cardCount: 99 });
    expect(partial.ok).toBe(true);
    if (partial.ok) {
      expect(partial.config.frontQrSizeMm).toBe(FRONT_QR_MAX_MM);
      expect(partial.config.cardCount).toBe(48);
      expect(partial.config.cardVisibility.frontQr).toBe(true);
    }

    const bad = parsePrintKitConfig("{not valid json");
    expect(bad.ok).toBe(false);
  });

  it("preserves custom field edits when switching print language or host URL", () => {
    const enDefaults = createDefaultCardCopy("dropnote.ch", "", "en");
    const deDefaults = createDefaultCardCopy("dropnote.ch", "", "de");
    const edited = {
      ...enDefaults,
      frontHeadline: "Custom Cafe Drop",
    };

    const merged = applyDefaultsPreservingCustom(edited, enDefaults, deDefaults);
    expect(merged.next.frontHeadline).toBe("Custom Cafe Drop");
    expect(merged.next.backNotice).toBe(deDefaults.backNotice);
    expect(merged.preservedKeys).toEqual(["frontHeadline"]);
  });

  it("splits optional 6-digit Chat ID values into fixed 6-cell arrays", () => {
    expect(parseChatIdCells("")).toEqual(["", "", "", "", "", ""]);
    expect(parseChatIdCells(" 74 92a99 ")).toEqual(["7", "4", "9", "2", "A", "9"]);
    expect(parseChatIdCells("123456")).toEqual(["1", "2", "3", "4", "5", "6"]);

    const cfg = createDefaultPrintKitConfig({ locale: "en" });
    expect(cfg.cardVisibility.frontChatIdBox).toBe(true);
    const parsed = parsePrintKitConfig({
      cardVisibility: { frontChatIdBox: false },
      cardCopy: { frontChatIdLabel: "Code", frontChatIdValue: "839201" },
    });
    expect(parsed.ok).toBe(true);
    if (parsed.ok) {
      expect(parsed.config.cardVisibility.frontChatIdBox).toBe(false);
      expect(parsed.config.cardCopy.frontChatIdLabel).toBe("Code");
      expect(parsed.config.cardCopy.frontChatIdValue).toBe("839201");
    }
  });
});
