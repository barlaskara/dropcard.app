import type { jsPDF as JsPDFConstructor } from "jspdf";
import QRCode from "qrcode";
import {
  BRAND_PASTEL_ACCENTS,
  PRINT_GEOMETRY,
  chunkArray,
  getDuplexCardRects,
  getDuplexCutLines,
  getFoldableCutLines,
  getFoldableStripRects,
  mirrorRowsForDuplex,
  normalizeHostLabel,
  parseStepLines,
  type CardColorMode,
  type CardSideMode,
  type DropCodeCardCopy,
  type FlyerCopy,
} from "./types";

type JsPDFDoc = InstanceType<typeof JsPDFConstructor>;

function sanitizePdfText(text: string): string {
  return text
    .replaceAll("\u2192", "->")
    .replaceAll("\u21aa", "->")
    .replaceAll("\u25cb", "O")
    .replaceAll("\u25cf", "*")
    .replaceAll("\u2014", "-")
    .replaceAll("\u2013", "-")
    .replaceAll("\u00d7", "x")
    .replaceAll("\u2026", "...")
    .replaceAll("\u2018", "'")
    .replaceAll("\u2019", "'")
    .replaceAll("\u201c", '"')
    .replaceAll("\u201d", '"')
    .replace(/[^\x20-\xFF]/g, "");
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const n = Number.parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function triggerBlobDownload(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.style.display = "none";
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => {
    URL.revokeObjectURL(url);
  }, 4000);
}

async function makeQrDataUrl(value: string): Promise<string> {
  return QRCode.toDataURL(value, {
    margin: 1,
    width: 512,
    errorCorrectionLevel: "M",
    color: {
      dark: "#09090b",
      light: "#ffffff",
    },
  });
}

function drawDashedRect(
  doc: JsPDFDoc,
  x: number,
  y: number,
  w: number,
  h: number,
  color: [number, number, number] = [156, 156, 164],
  lineWidth = 0.24,
) {
  doc.setDrawColor(...color);
  doc.setLineWidth(lineWidth);
  doc.setLineDashPattern([1.4, 1.3], 0);
  doc.rect(x, y, w, h, "S");
  doc.setLineDashPattern([], 0);
}

/**
 * Draws exterior L-shaped corner crop marks cleanly outside `(x, y, w, h)`
 * so scissors / rotary cutters have sharp outer guides without marking the cut card.
 */
function drawCardCropMarks(
  doc: JsPDFDoc,
  x: number,
  y: number,
  w: number,
  h: number,
) {
  const { CROP_OFFSET_MM: off, CROP_LENGTH_MM: len } = PRINT_GEOMETRY;
  doc.setDrawColor(113, 113, 122);
  doc.setLineWidth(0.22);

  // Top-Left
  doc.line(x - off - len, y, x - off, y);
  doc.line(x, y - off - len, x, y - off);
  // Top-Right
  doc.line(x + w + off, y, x + w + off + len, y);
  doc.line(x + w, y - off - len, x + w, y - off);
  // Bottom-Left
  doc.line(x - off - len, y + h, x - off, y + h);
  doc.line(x, y + h + off, x, y + h + off + len);
  // Bottom-Right
  doc.line(x + w + off, y + h, x + w + off + len, y + h);
  doc.line(x + w, y + h + off, x + w, y + h + off + len);
}

/**
 * Draws exterior trim ticks along all 4 sheet margins aligned 1:1 with card cut edges.
 */
function drawSheetEdgeTrimTicks(
  doc: JsPDFDoc,
  verticalCuts: number[],
  horizontalCuts: number[],
  sideMarginMm: number,
  topMarginMm: number,
) {
  doc.setDrawColor(161, 161, 170);
  doc.setLineWidth(0.2);

  // Top & Bottom exterior ticks inside outer 28 mm vertical margins (y: 18.5..24.0 & 273..278.5)
  const topTickStart = Math.max(17.5, topMarginMm - 9.5);
  const topTickEnd = topMarginMm - 4.0;
  const botTickStart = PRINT_GEOMETRY.A4_HEIGHT_MM - topMarginMm + 4.0;
  const botTickEnd = Math.min(
    PRINT_GEOMETRY.A4_HEIGHT_MM - 17.5,
    PRINT_GEOMETRY.A4_HEIGHT_MM - topMarginMm + 9.5,
  );

  for (const vx of verticalCuts) {
    doc.line(vx, topTickStart, vx, topTickEnd);
    doc.line(vx, botTickStart, vx, botTickEnd);
  }

  // Left & Right exterior ticks inside outer horizontal margins
  const leftTickStart = 2.5;
  const leftTickEnd = Math.max(leftTickStart + 2, sideMarginMm - 2.2);
  const rightTickStart =
    PRINT_GEOMETRY.A4_WIDTH_MM - sideMarginMm + 2.2;
  const rightTickEnd = PRINT_GEOMETRY.A4_WIDTH_MM - 2.5;

  for (const hy of horizontalCuts) {
    doc.line(leftTickStart, hy, leftTickEnd, hy);
    doc.line(rightTickStart, hy, rightTickEnd, hy);
  }
}

function drawPastelAccentBar(
  doc: JsPDFDoc,
  x: number,
  y: number,
  w: number,
  h: number,
  colorMode: CardColorMode,
) {
  if (colorMode === "monochrome") {
    doc.setFillColor(24, 24, 27);
    doc.rect(x, y, w, h, "F");
    return;
  }
  const segW = w / BRAND_PASTEL_ACCENTS.length;
  BRAND_PASTEL_ACCENTS.forEach((hex, idx) => {
    const [r, g, b] = hexToRgb(hex);
    doc.setFillColor(r, g, b);
    doc.rect(x + idx * segW, y, segW, h, "F");
  });
}

function drawMiniBrandIcon(
  doc: JsPDFDoc,
  x: number,
  y: number,
  size: number,
  colorMode: CardColorMode,
) {
  if (colorMode === "ink-saver") {
    doc.setFillColor(255, 247, 237);
    doc.setDrawColor(253, 164, 175);
  } else {
    doc.setFillColor(255, 255, 255);
    doc.setDrawColor(82, 82, 91);
  }
  doc.setLineWidth(0.22);
  doc.roundedRect(x, y, size, size, size * 0.22, size * 0.22, "FD");

  const inset = size * 0.28;
  const rDot = size * 0.11;
  const dots: { cx: number; cy: number; rgb: [number, number, number]; donut?: boolean }[] = [
    {
      cx: x + inset,
      cy: y + inset,
      rgb: colorMode === "ink-saver" ? [8, 145, 178] : [24, 24, 27],
      donut: true,
    },
    {
      cx: x + size - inset,
      cy: y + inset,
      rgb: colorMode === "ink-saver" ? [59, 130, 246] : [24, 24, 27],
    },
    {
      cx: x + inset,
      cy: y + size - inset,
      rgb: colorMode === "ink-saver" ? [16, 185, 129] : [24, 24, 27],
    },
    {
      cx: x + size - inset,
      cy: y + size - inset,
      rgb: colorMode === "ink-saver" ? [244, 63, 94] : [24, 24, 27],
    },
  ];

  for (const dot of dots) {
    if (dot.donut) {
      doc.setDrawColor(...dot.rgb);
      doc.setLineWidth(size * 0.08);
      doc.circle(dot.cx, dot.cy, rDot, "S");
    } else {
      doc.setFillColor(...dot.rgb);
      doc.circle(dot.cx, dot.cy, rDot, "F");
    }
  }
}

/**
 * Draws a crisp vector curved corner arrow signaling "flip to back guide".
 */
function drawFlipArrow(doc: JsPDFDoc, x: number, y: number, w = 3.8, h = 2.8) {
  doc.setDrawColor(39, 39, 42);
  doc.setLineWidth(0.32);
  const startX = x;
  const startY = y + h * 0.85;
  const midX = x + w * 0.68;
  const midY = y + h * 0.85;
  const tipX = x + w * 0.86;
  const tipY = y + h * 0.16;

  doc.line(startX, startY, midX, midY);
  doc.line(midX, midY, tipX, tipY);
  doc.line(tipX - 0.9, tipY + 0.35, tipX, tipY);
  doc.line(tipX + 0.35, tipY + 0.95, tipX, tipY);
}

/**
 * Renders cleanly inside the top 28 mm margin (y=12 mm, rule at y=15.5 mm),
 * completely above card crop ticks (`y >= 18.5 mm`) and the card grid (`y = 28 mm`).
 */
function drawA4SheetHeader(
  doc: JsPDFDoc,
  leftText: string,
  rightText: string,
  sideMargin: number,
) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(39, 39, 42);
  doc.text(sanitizePdfText(leftText), sideMargin, 12.2);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(6.9);
  doc.setTextColor(113, 113, 122);
  doc.text(
    sanitizePdfText(rightText),
    PRINT_GEOMETRY.A4_WIDTH_MM - sideMargin,
    12.2,
    { align: "right" },
  );

  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.24);
  doc.line(sideMargin, 15.2, PRINT_GEOMETRY.A4_WIDTH_MM - sideMargin, 15.2);
}

function drawMiniTarotFront(
  doc: JsPDFDoc,
  x: number,
  y: number,
  {
    hostLabel,
    colorMode,
    showCenterHint,
    copy,
    withCutBorder = true,
  }: {
    hostLabel: string;
    colorMode: CardColorMode;
    showCenterHint: boolean;
    copy: DropCodeCardCopy;
    withCutBorder?: boolean;
  },
) {
  const {
    CARD_W_MM,
    CARD_H_MM,
    MARKER_ZONE_MM,
    FRONT_FOOTER_Y_MM,
    MARKER_DIAM_RATIO,
    MARKER_INSET_RATIO,
    DONUT_INNER_RATIO,
    DRAW_BOX_INSET_RATIO,
  } = PRINT_GEOMETRY;

  // Pure white card substrate (ink-saver & max OpenCV contrast)
  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, CARD_W_MM, CARD_H_MM, "F");

  if (withCutBorder) {
    drawDashedRect(doc, x, y, CARD_W_MM, CARD_H_MM, [156, 156, 164], 0.24);
    drawCardCropMarks(doc, x, y, CARD_W_MM, CARD_H_MM);
  }

  // Top 45 × 45 mm DropCode marker geometry
  const rOuter = (MARKER_ZONE_MM * MARKER_DIAM_RATIO) / 2; // 2.07 mm
  const centerOffset = MARKER_ZONE_MM * MARKER_INSET_RATIO + rOuter; // 4.32 mm
  const rInner = rOuter * DONUT_INNER_RATIO; // ~0.95 mm

  const corners = [
    { cx: x + centerOffset, cy: y + centerOffset, donut: true },
    { cx: x + MARKER_ZONE_MM - centerOffset, cy: y + centerOffset, donut: false },
    { cx: x + MARKER_ZONE_MM - centerOffset, cy: y + MARKER_ZONE_MM - centerOffset, donut: false },
    { cx: x + centerOffset, cy: y + MARKER_ZONE_MM - centerOffset, donut: false },
  ];

  for (const corner of corners) {
    doc.setFillColor(9, 9, 11);
    doc.circle(corner.cx, corner.cy, rOuter, "F");
    if (corner.donut) {
      doc.setFillColor(255, 255, 255);
      doc.circle(corner.cx, corner.cy, rInner, "F");
    }
  }

  if (showCenterHint) {
    const inset = MARKER_ZONE_MM * DRAW_BOX_INSET_RATIO; // 10.125 mm
    const boxSize = MARKER_ZONE_MM - inset * 2; // 24.75 mm
    drawDashedRect(doc, x + inset, y + inset, boxSize, boxSize, [228, 228, 231], 0.22);
  }

  // y + 45 mm .. y + 50.5 mm stays pure untouched white (QUIET_BUFFER_MM = 5.5 mm)

  const barY = y + FRONT_FOOTER_Y_MM;
  drawPastelAccentBar(doc, x, barY, CARD_W_MM, colorMode === "ink-saver" ? 0.9 : 0.4, colorMode);

  const padX = 2.3;
  const innerW = CARD_W_MM - padX * 2;
  let cursorY = barY + 3.4;

  drawMiniBrandIcon(doc, x + padX, cursorY - 2.3, 2.9, colorMode);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.6);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.frontHeadline), x + padX + 3.8, cursorY, {
    maxWidth: innerW - 3.8,
  });

  cursorY += 3.6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(hostLabel), x + padX, cursorY, { maxWidth: innerW });

  const hasVenueTag = Boolean(copy.venueTag.trim());
  if (hasVenueTag) {
    cursorY += 1.4;
    const tagText = sanitizePdfText(copy.venueTag.trim());
    if (colorMode === "ink-saver") {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
    } else {
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(212, 212, 216);
    }
    doc.setLineWidth(0.2);
    doc.roundedRect(x + padX, cursorY, innerW, 2.9, 0.7, 0.7, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.8);
    doc.setTextColor(39, 39, 42);
    doc.text(tagText, x + padX + 1.0, cursorY + 2.05, { maxWidth: innerW - 2.0 });
  }

  // ~1.5x larger front guidance text cleanly wrapped beside flip arrow
  const maxSubLines = hasVenueTag ? 3 : 4;
  const subLines: string[] = doc
    .splitTextToSize(sanitizePdfText(copy.frontSubline), innerW - 4.8)
    .slice(0, maxSubLines);
  const subLineHeight = 2.65;
  const subStartY = y + CARD_H_MM - 1.5 - (subLines.length - 1) * subLineHeight;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.2);
  doc.setTextColor(39, 39, 42);
  subLines.forEach((line, idx) => {
    doc.text(line, x + padX, subStartY + idx * subLineHeight);
  });

  drawFlipArrow(doc, x + CARD_W_MM - padX - 3.9, y + CARD_H_MM - 4.3, 3.7, 2.6);
}

const PDF_BULLET_RGB: readonly [number, number, number][] = [
  [8, 145, 178],
  [59, 130, 246],
  [16, 185, 129],
  [244, 63, 94],
];

function drawStepList(
  doc: JsPDFDoc,
  x: number,
  startY: number,
  innerW: number,
  steps: string[],
  maxY: number,
  colorMode: CardColorMode,
  colorOffset: number,
): number {
  let cursorY = startY;
  const textIndent = 2.2;
  const stepLineHeight = 1.9;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.95);

  steps.forEach((step, idx) => {
    const wrapped: string[] = doc.splitTextToSize(
      sanitizePdfText(step),
      innerW - textIndent,
    );
    if (cursorY > maxY) return;

    const rgb: [number, number, number] =
      colorMode === "monochrome"
        ? [24, 24, 27]
        : PDF_BULLET_RGB[(idx + colorOffset) % PDF_BULLET_RGB.length]!;
    doc.setFillColor(...rgb);
    doc.circle(x + 0.6, cursorY - 0.55, 0.5, "F");

    doc.setTextColor(63, 63, 70);
    for (const line of wrapped) {
      if (cursorY > maxY) break;
      doc.text(line, x + textIndent, cursorY);
      cursorY += stepLineHeight;
    }
    cursorY += 0.35;
  });

  return cursorY;
}

function drawMiniTarotBack(
  doc: JsPDFDoc,
  x: number,
  y: number,
  cardNumber: number,
  {
    hostLabel,
    colorMode,
    copy,
    withCutBorder = true,
  }: {
    hostLabel: string;
    colorMode: CardColorMode;
    copy: DropCodeCardCopy;
    withCutBorder?: boolean;
  },
) {
  const { CARD_W_MM, CARD_H_MM } = PRINT_GEOMETRY;

  doc.setFillColor(255, 255, 255);
  doc.rect(x, y, CARD_W_MM, CARD_H_MM, "F");

  if (withCutBorder) {
    drawDashedRect(doc, x, y, CARD_W_MM, CARD_H_MM, [156, 156, 164], 0.24);
    drawCardCropMarks(doc, x, y, CARD_W_MM, CARD_H_MM);
  }

  drawPastelAccentBar(doc, x, y, CARD_W_MM, colorMode === "ink-saver" ? 1.0 : 0.65, colorMode);

  const padX = 2.3;
  const innerW = CARD_W_MM - padX * 2;
  let cursorY = y + 3.0;

  drawMiniBrandIcon(doc, x + padX, cursorY - 0.3, 3.4, colorMode);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.8);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(hostLabel), x + padX + 4.4, cursorY + 2.3, {
    maxWidth: innerW - 9.5,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.0);
  doc.setTextColor(113, 113, 122);
  doc.text(`#${cardNumber}`, x + CARD_W_MM - padX, cursorY + 2.2, { align: "right" });

  cursorY += 3.8;
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.2);
  doc.line(x + padX, cursorY, x + CARD_W_MM - padX, cursorY);
  cursorY += 2.0;

  if (copy.venueTag.trim()) {
    if (colorMode === "ink-saver") {
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(186, 230, 253);
    } else {
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(212, 212, 216);
    }
    doc.setLineWidth(0.2);
    doc.roundedRect(x + padX, cursorY - 1.3, innerW, 3.3, 0.8, 0.8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.1);
    doc.setTextColor(24, 24, 27);
    doc.text(sanitizePdfText(copy.venueTag.trim()), x + padX + 1.0, cursorY + 1.0, {
      maxWidth: innerW - 2.0,
    });
    cursorY += 3.6;
  }

  if (copy.backNotice.trim()) {
    const noticeLines: string[] = doc
      .splitTextToSize(sanitizePdfText(copy.backNotice.trim()), innerW - 2.2)
      .slice(0, 2);
    const noticeLineH = 1.85;
    const noticeH = 1.6 + noticeLines.length * noticeLineH;
    if (colorMode === "ink-saver") {
      doc.setFillColor(255, 251, 235);
      doc.setDrawColor(252, 211, 77);
    } else {
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(161, 161, 170);
    }
    doc.setLineWidth(0.2);
    doc.roundedRect(x + padX, cursorY - 1.3, innerW, noticeH, 0.8, 0.8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(4.8);
    doc.setTextColor(24, 24, 27);
    noticeLines.forEach((line, idx) => {
      doc.text(line, x + CARD_W_MM / 2, cursorY + 0.65 + idx * noticeLineH, {
        align: "center",
      });
    });
    cursorY += noticeH + 0.9;
  }

  // Reserve bottom region for Footer link + Two Separate Safety Boxes (lifted above footer)
  const footerTextY = y + CARD_H_MM - 1.8;
  const footerRuleY = footerTextY - 2.6;

  const safetyLineH = 1.85;
  const safetyLines: string[] = doc
    .splitTextToSize(sanitizePdfText(copy.safetyBody), innerW - 2.8)
    .slice(0, 3);
  const safetyBoxH = 3.6 + safetyLines.length * safetyLineH;
  const safetyBoxY = footerRuleY - 1.8 - safetyBoxH;

  const ageLines: string[] = doc
    .splitTextToSize(sanitizePdfText(copy.ageBody), innerW - 2.8)
    .slice(0, 2);
  const ageBoxH = 3.6 + ageLines.length * safetyLineH;
  const ageBoxY = safetyBoxY - 1.0 - ageBoxH;

  // 1. Drawn inside? You got a Note!
  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.5);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.receiverHeading).toUpperCase(), x + padX, cursorY, {
    maxWidth: innerW,
  });
  cursorY += 2.2;

  cursorY = drawStepList(
    doc,
    x + padX,
    cursorY,
    innerW,
    parseStepLines(copy.receiverBody),
    ageBoxY - 8.5,
    colorMode,
    0,
  );

  cursorY += 0.4;
  doc.setDrawColor(228, 228, 231);
  doc.line(x + padX, cursorY, x + CARD_W_MM - padX, cursorY);
  cursorY += 2.1;

  // 2. Blank card? Drop a Note
  if (cursorY < ageBoxY - 4.0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.5);
    doc.setTextColor(9, 9, 11);
    doc.text(sanitizePdfText(copy.senderHeading).toUpperCase(), x + padX, cursorY, {
      maxWidth: innerW,
    });
    cursorY += 2.2;

    drawStepList(
      doc,
      x + padX,
      cursorY,
      innerW,
      parseStepLines(copy.senderBody),
      ageBoxY - 1.2,
      colorMode,
      1,
    );
  }

  // Box 1: Age Requirement
  if (colorMode === "ink-saver") {
    doc.setFillColor(240, 249, 255);
    doc.setDrawColor(125, 211, 252);
  } else {
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(161, 161, 170);
  }
  doc.setLineWidth(0.22);
  doc.roundedRect(x + padX, ageBoxY, innerW, ageBoxH, 1.0, 1.0, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.0);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.ageHeading).toUpperCase(), x + padX + 1.3, ageBoxY + 2.3, {
    maxWidth: innerW - 2.6,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.75);
  doc.setTextColor(63, 63, 70);
  ageLines.forEach((line, idx) => {
    doc.text(line, x + padX + 1.3, ageBoxY + 4.3 + idx * safetyLineH);
  });

  // Box 2: Your Safety First
  if (colorMode === "ink-saver") {
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(253, 164, 175);
  } else {
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(161, 161, 170);
  }
  doc.setLineWidth(0.22);
  doc.roundedRect(x + padX, safetyBoxY, innerW, safetyBoxH, 1.0, 1.0, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.0);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.safetyHeading).toUpperCase(), x + padX + 1.3, safetyBoxY + 2.3, {
    maxWidth: innerW - 2.6,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(4.75);
  doc.setTextColor(63, 63, 70);
  safetyLines.forEach((line, idx) => {
    doc.text(line, x + padX + 1.3, safetyBoxY + 4.3 + idx * safetyLineH);
  });

  // Bottom link (fully visible, dark bold)
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.2);
  doc.line(x + padX, footerRuleY, x + CARD_W_MM - padX, footerRuleY);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.2);
  doc.setTextColor(24, 24, 27);
  doc.text(sanitizePdfText(copy.footerNote), x + CARD_W_MM / 2, footerTextY, {
    align: "center",
    maxWidth: innerW,
  });
}

export async function exportDropCodeCardsPdf({
  count,
  sideMode,
  colorMode,
  showCenterHint,
  appOrigin,
  copy,
}: {
  count: number;
  sideMode: CardSideMode;
  colorMode: CardColorMode;
  showCenterHint: boolean;
  appOrigin: string;
  copy: DropCodeCardCopy;
}) {
  const { jsPDF } = await import("jspdf");
  const hostLabel = normalizeHostLabel(appOrigin);
  const indices = Array.from({ length: count }, (_, i) => i);
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });

  if (sideMode === "foldable") {
    const pages = chunkArray(indices, PRINT_GEOMETRY.FOLD_PER_PAGE);
    const { verticalCuts, horizontalCuts } = getFoldableCutLines();

    pages.forEach((pageIndices, pageIdx) => {
      if (pageIdx > 0) doc.addPage();
      const suffix = pages.length > 1 ? ` · Page ${pageIdx + 1}/${pages.length}` : "";
      drawA4SheetHeader(
        doc,
        `FOLDABLE MINI TAROT DROPCODES (90 x 75 MM · ${pageIndices.length} CARDS${suffix})`,
        `Actual Size 100% · Fold center spine · ${hostLabel}`,
        PRINT_GEOMETRY.FOLD_LEFT_MM,
      );
      drawSheetEdgeTrimTicks(
        doc,
        verticalCuts,
        horizontalCuts,
        PRINT_GEOMETRY.FOLD_LEFT_MM,
        PRINT_GEOMETRY.FOLD_TOP_MM,
      );

      const rects = getFoldableStripRects(pageIndices.length);
      pageIndices.forEach((cardIdx, pos) => {
        const rect = rects[pos]!;
        drawMiniTarotFront(doc, rect.x, rect.y, {
          hostLabel,
          colorMode,
          showCenterHint,
          copy,
          withCutBorder: false,
        });
        drawMiniTarotBack(doc, rect.x + PRINT_GEOMETRY.CARD_W_MM, rect.y, cardIdx + 1, {
          hostLabel,
          colorMode,
          copy,
          withCutBorder: false,
        });

        drawDashedRect(doc, rect.x, rect.y, rect.w, rect.h, [130, 130, 140], 0.25);
        drawCardCropMarks(doc, rect.x, rect.y, rect.w, rect.h);

        doc.setDrawColor(161, 161, 170);
        doc.setLineWidth(0.24);
        doc.setLineDashPattern([1.2, 1.2], 0);
        doc.line(
          rect.x + PRINT_GEOMETRY.CARD_W_MM,
          rect.y,
          rect.x + PRINT_GEOMETRY.CARD_W_MM,
          rect.y + rect.h,
        );
        doc.setLineDashPattern([], 0);
      });
    });

    const blob = doc.output("blob");
    triggerBlobDownload(blob, "dropnote-dropcode-cards-foldable-a4.pdf");
    return;
  }

  const pages = chunkArray(indices, PRINT_GEOMETRY.DUPLEX_PER_PAGE);
  const { verticalCuts, horizontalCuts } = getDuplexCutLines();
  const fullGridRects = getDuplexCardRects(PRINT_GEOMETRY.DUPLEX_PER_PAGE);
  const showFront = sideMode === "both" || sideMode === "front";
  const showBack = sideMode === "both" || sideMode === "back";
  let isFirstPage = true;

  pages.forEach((pageIndices, pageIdx) => {
    const suffix = pages.length > 1 ? ` · Page ${pageIdx + 1}/${pages.length}` : "";

    if (showFront) {
      if (!isFirstPage) doc.addPage();
      isFirstPage = false;

      drawA4SheetHeader(
        doc,
        `FRONT · MINI TAROT DROPCODES (45 x 75 MM · ${pageIndices.length} CARDS${suffix})`,
        `Print 100% Actual Size · Long-edge duplex flip · ${hostLabel}`,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
      );
      drawSheetEdgeTrimTicks(
        doc,
        verticalCuts,
        horizontalCuts,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
        PRINT_GEOMETRY.DUPLEX_TOP_MM,
      );

      pageIndices.forEach((_, pos) => {
        const rect = fullGridRects[pos]!;
        drawMiniTarotFront(doc, rect.x, rect.y, {
          hostLabel,
          colorMode,
          showCenterHint,
          copy,
          withCutBorder: true,
        });
      });
    }

    if (showBack) {
      if (!isFirstPage) doc.addPage();
      isFirstPage = false;

      drawA4SheetHeader(
        doc,
        `BACK · MINI TAROT GUIDE (MIRRORED 1:1 DUPLEX${suffix})`,
        `Print 100% Actual Size · Long-edge duplex flip · ${hostLabel}`,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
      );
      drawSheetEdgeTrimTicks(
        doc,
        verticalCuts,
        horizontalCuts,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
        PRINT_GEOMETRY.DUPLEX_TOP_MM,
      );

      const mirrored = mirrorRowsForDuplex(pageIndices, PRINT_GEOMETRY.DUPLEX_COLS);
      mirrored.forEach((cardIdx, pos) => {
        const rect = fullGridRects[pos]!;
        if (cardIdx !== null) {
          drawMiniTarotBack(doc, rect.x, rect.y, cardIdx + 1, {
            hostLabel,
            colorMode,
            copy,
            withCutBorder: true,
          });
        }
      });
    }
  });

  const blob = doc.output("blob");
  triggerBlobDownload(blob, "dropnote-dropcode-cards-tarot-a4.pdf");
}

export async function exportFlyerPdf({
  appOrigin,
  colorMode,
  includeQr,
  includeStarterCard,
  showCenterHint,
  flyerCopy,
  cardCopy,
}: {
  appOrigin: string;
  colorMode: CardColorMode;
  includeQr: boolean;
  includeStarterCard: boolean;
  showCenterHint: boolean;
  flyerCopy: FlyerCopy;
  cardCopy: DropCodeCardCopy;
}) {
  const { jsPDF } = await import("jspdf");
  const cleanOrigin = appOrigin.replace(/\/+$/, "");
  const hostLabel = normalizeHostLabel(cleanOrigin);
  const qrDataUrl = includeQr ? await makeQrDataUrl(cleanOrigin) : null;

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const marginX = 16;
  const contentW = PRINT_GEOMETRY.A4_WIDTH_MM - marginX * 2;

  drawPastelAccentBar(doc, 0, 0, PRINT_GEOMETRY.A4_WIDTH_MM, 3.2, colorMode);

  drawMiniBrandIcon(doc, marginX, 14, 10, colorMode);
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.setTextColor(9, 9, 11);
  const headerLine = flyerCopy.venueLine.trim()
    ? `DROPNOTE  ·  ${hostLabel}  ·  ${flyerCopy.venueLine.trim().toUpperCase()}`
    : `DROPNOTE  ·  ${hostLabel}`;
  doc.text(sanitizePdfText(headerLine), marginX + 13.5, 20.4, {
    maxWidth: includeQr ? contentW - 60 : contentW - 14,
  });

  const qrBoxSize = 42;
  if (qrDataUrl) {
    const qrBoxX = PRINT_GEOMETRY.A4_WIDTH_MM - marginX - qrBoxSize;
    const qrBoxY = 14;
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.35);
    doc.roundedRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize + 10, 2.5, 2.5, "FD");
    doc.addImage(qrDataUrl, "PNG", qrBoxX + 3.5, qrBoxY + 3, qrBoxSize - 7, qrBoxSize - 7);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(24, 24, 27);
    doc.text("SCAN TO OPEN", qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 1.2, {
      align: "center",
    });
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.setTextColor(9, 9, 11);
    doc.text(sanitizePdfText(hostLabel), qrBoxX + qrBoxSize / 2, qrBoxY + qrBoxSize + 6.2, {
      align: "center",
    });
  }

  const leftTextW = includeQr ? contentW - qrBoxSize - 10 : contentW;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(21);
  doc.setTextColor(9, 9, 11);
  const headlineLines: string[] = doc.splitTextToSize(
    sanitizePdfText(flyerCopy.headline),
    leftTextW,
  );
  doc.text(headlineLines, marginX, 34);

  const afterHeadlineY = 34 + headlineLines.length * 8.2 + 3;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(10);
  doc.setTextColor(63, 63, 70);
  const subLines: string[] = doc.splitTextToSize(sanitizePdfText(flyerCopy.subline), leftTextW);
  doc.text(subLines, marginX, afterHeadlineY);

  const mastheadBottomY = Math.max(
    includeQr ? 14 + qrBoxSize + 15 : 0,
    afterHeadlineY + subLines.length * 4.7 + 7,
  );
  doc.setDrawColor(9, 9, 11);
  doc.setLineWidth(0.65);
  doc.line(marginX, mastheadBottomY, PRINT_GEOMETRY.A4_WIDTH_MM - marginX, mastheadBottomY);

  let cursorY = mastheadBottomY + 8.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(113, 113, 122);
  doc.text(
    sanitizePdfText(`HOW IT WORKS  ·  OPEN ${hostLabel.toUpperCase()}  ·  ZERO APP INSTALL`),
    marginX,
    cursorY,
  );

  cursorY += 4.5;
  const colGap = 5;
  const colW = (contentW - colGap * 2) / 3;
  const boxH = 40;
  const steps = [
    { title: flyerCopy.step1Title, body: flyerCopy.step1Body, accent: BRAND_PASTEL_ACCENTS[0] },
    { title: flyerCopy.step2Title, body: flyerCopy.step2Body, accent: BRAND_PASTEL_ACCENTS[1] },
    { title: flyerCopy.step3Title, body: flyerCopy.step3Body, accent: BRAND_PASTEL_ACCENTS[3] },
  ];

  steps.forEach((step, idx) => {
    const bx = marginX + idx * (colW + colGap);
    doc.setDrawColor(212, 212, 216);
    doc.setLineWidth(0.35);
    doc.roundedRect(bx, cursorY, colW, boxH, 2.2, 2.2, "S");

    if (colorMode === "ink-saver") {
      const [r, g, b] = hexToRgb(step.accent);
      doc.setFillColor(r, g, b);
      doc.rect(bx + 1, cursorY, colW - 2, 1.3, "F");
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(11.5);
    doc.setTextColor(9, 9, 11);
    doc.text(sanitizePdfText(step.title), bx + 4, cursorY + 8.5, { maxWidth: colW - 8 });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.4);
    doc.setTextColor(63, 63, 70);
    const lines: string[] = doc.splitTextToSize(sanitizePdfText(step.body), colW - 8);
    doc.text(lines, bx + 4, cursorY + 15.5);
  });

  cursorY += boxH + 7;
  const safetyLines: string[] = doc.splitTextToSize(
    sanitizePdfText(flyerCopy.safetyLine),
    contentW - 8,
  );
  const safetyH = 5.5 + safetyLines.length * 4.1;
  if (colorMode === "ink-saver") {
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(253, 164, 175);
  } else {
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(161, 161, 170);
  }
  doc.setLineWidth(0.3);
  doc.roundedRect(marginX, cursorY, contentW, safetyH, 2.2, 2.2, "FD");
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.4);
  doc.setTextColor(39, 39, 42);
  doc.text(safetyLines, marginX + 4, cursorY + 5.2);

  cursorY += safetyH + 8;

  if (includeStarterCard && cursorY + PRINT_GEOMETRY.FOLD_H_MM + 12 <= PRINT_GEOMETRY.A4_HEIGHT_MM) {
    doc.setDrawColor(228, 228, 231);
    doc.setLineWidth(0.3);
    doc.line(marginX, cursorY, PRINT_GEOMETRY.A4_WIDTH_MM - marginX, cursorY);

    const slipLabelY = cursorY + 7;
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.setTextColor(24, 24, 27);
    doc.text("STARTER MINI TAROT CARD · 90 x 75 MM (FOLDS TO 45 x 75 MM)", marginX, slipLabelY);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(7.2);
    doc.setTextColor(113, 113, 122);
    doc.text(
      "Left = Front DropCode · Right = Back Guide",
      PRINT_GEOMETRY.A4_WIDTH_MM - marginX,
      slipLabelY,
      { align: "right" },
    );

    const stripX = (PRINT_GEOMETRY.A4_WIDTH_MM - PRINT_GEOMETRY.FOLD_W_MM) / 2;
    const stripY = slipLabelY + 4;

    drawMiniTarotFront(doc, stripX, stripY, {
      hostLabel,
      colorMode,
      showCenterHint,
      copy: cardCopy,
      withCutBorder: false,
    });
    drawMiniTarotBack(doc, stripX + PRINT_GEOMETRY.CARD_W_MM, stripY, 1, {
      hostLabel,
      colorMode,
      copy: cardCopy,
      withCutBorder: false,
    });
    drawDashedRect(
      doc,
      stripX,
      stripY,
      PRINT_GEOMETRY.FOLD_W_MM,
      PRINT_GEOMETRY.FOLD_H_MM,
      [113, 113, 122],
      0.3,
    );
    drawCardCropMarks(doc, stripX, stripY, PRINT_GEOMETRY.FOLD_W_MM, PRINT_GEOMETRY.FOLD_H_MM);

    doc.setDrawColor(161, 161, 170);
    doc.setLineWidth(0.24);
    doc.setLineDashPattern([1.2, 1.2], 0);
    doc.line(
      stripX + PRINT_GEOMETRY.CARD_W_MM,
      stripY,
      stripX + PRINT_GEOMETRY.CARD_W_MM,
      stripY + PRINT_GEOMETRY.FOLD_H_MM,
    );
    doc.setLineDashPattern([], 0);
  } else {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8.5);
    doc.setTextColor(113, 113, 122);
    doc.text("Text-only 48h ephemeral chats · Built for real-world spaces", marginX, cursorY + 4);
    doc.text(sanitizePdfText(hostLabel), PRINT_GEOMETRY.A4_WIDTH_MM - marginX, cursorY + 4, {
      align: "right",
    });
  }

  const blob = doc.output("blob");
  triggerBlobDownload(blob, "dropnote-flyer-a4.pdf");
}
