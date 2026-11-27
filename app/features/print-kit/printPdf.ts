import type { jsPDF as JsPDFConstructor } from "jspdf";
import QRCode from "qrcode";
import {
  BRAND_PASTEL_ACCENTS,
  PRINT_GEOMETRY,
  chunkArray,
  mirrorRowsForDuplex,
  normalizeHostLabel,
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
  color: [number, number, number] = [161, 161, 170],
  lineWidth = 0.25,
) {
  doc.setDrawColor(...color);
  doc.setLineWidth(lineWidth);
  doc.setLineDashPattern([1.4, 1.3], 0);
  doc.rect(x, y, w, h, "S");
  doc.setLineDashPattern([], 0);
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
  // Subtle L-curve from left-bottom up to top-right
  const startX = x;
  const startY = y + h * 0.85;
  const midX = x + w * 0.68;
  const midY = y + h * 0.85;
  const tipX = x + w * 0.86;
  const tipY = y + h * 0.16;

  doc.line(startX, startY, midX, midY);
  doc.line(midX, midY, tipX, tipY);
  // Arrowhead
  doc.line(tipX - 0.9, tipY + 0.35, tipX, tipY);
  doc.line(tipX + 0.35, tipY + 0.95, tipX, tipY);
}

function drawA4SheetHeader(doc: JsPDFDoc, leftText: string, rightText: string, leftMargin: number) {
  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.2);
  doc.setTextColor(39, 39, 42);
  doc.text(sanitizePdfText(leftText), leftMargin, 15);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.2);
  doc.setTextColor(113, 113, 122);
  doc.text(sanitizePdfText(rightText), PRINT_GEOMETRY.A4_WIDTH_MM - leftMargin, 15, {
    align: "right",
  });

  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.25);
  doc.line(leftMargin, 18.2, PRINT_GEOMETRY.A4_WIDTH_MM - leftMargin, 18.2);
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
    drawDashedRect(doc, x, y, CARD_W_MM, CARD_H_MM, [161, 161, 170], 0.25);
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

  // Note: y + 45 mm .. y + 50.5 mm (QUIET_BUFFER_MM = 5.5 mm) stays pure untouched white!

  // Accent divider below quiet buffer
  const barY = y + FRONT_FOOTER_Y_MM;
  drawPastelAccentBar(doc, x, barY, CARD_W_MM, colorMode === "ink-saver" ? 0.9 : 0.4, colorMode);

  const padX = 2.4;
  const innerW = CARD_W_MM - padX * 2;
  let cursorY = barY + 4.0;

  drawMiniBrandIcon(doc, x + padX, cursorY - 2.6, 3.2, colorMode);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(7.6);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.frontHeadline), x + padX + 4.3, cursorY, {
    maxWidth: innerW - 4.3,
  });

  cursorY += 4.5;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10.4);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(hostLabel), x + padX, cursorY, { maxWidth: innerW });

  if (copy.venueTag.trim()) {
    cursorY += 2.3;
    const tagText = sanitizePdfText(copy.venueTag.trim());
    if (colorMode === "ink-saver") {
      doc.setFillColor(255, 241, 242);
      doc.setDrawColor(254, 205, 211);
    } else {
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(212, 212, 216);
    }
    doc.setLineWidth(0.2);
    doc.roundedRect(x + padX, cursorY, innerW, 3.5, 0.8, 0.8, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.4);
    doc.setTextColor(39, 39, 42);
    doc.text(tagText, x + padX + 1.1, cursorY + 2.45, { maxWidth: innerW - 2.2 });
  }

  // Bottom subline + flip arrow cue
  const bottomY = y + CARD_H_MM - 2.1;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.7);
  doc.setTextColor(82, 82, 91);
  doc.text(sanitizePdfText(copy.frontSubline), x + padX, bottomY, {
    maxWidth: innerW - 5.2,
  });

  drawFlipArrow(doc, x + CARD_W_MM - padX - 4.0, bottomY - 2.4, 3.8, 2.7);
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
    drawDashedRect(doc, x, y, CARD_W_MM, CARD_H_MM, [180, 180, 188], 0.25);
  }

  drawPastelAccentBar(doc, x, y, CARD_W_MM, colorMode === "ink-saver" ? 1.1 : 0.7, colorMode);

  const padX = 2.5;
  const innerW = CARD_W_MM - padX * 2;
  let cursorY = y + 3.4;

  // Brand + big website domain + #N
  drawMiniBrandIcon(doc, x + padX, cursorY - 0.3, 3.8, colorMode);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(hostLabel), x + padX + 4.9, cursorY + 2.6, {
    maxWidth: innerW - 10.5,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.5);
  doc.setTextColor(113, 113, 122);
  doc.text(`#${cardNumber}`, x + CARD_W_MM - padX, cursorY + 2.5, { align: "right" });

  cursorY += 4.3;
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.2);
  doc.line(x + padX, cursorY, x + CARD_W_MM - padX, cursorY);
  cursorY += 2.3;

  // Optional Venue Tag
  if (copy.venueTag.trim()) {
    if (colorMode === "ink-saver") {
      doc.setFillColor(240, 249, 255);
      doc.setDrawColor(186, 230, 253);
    } else {
      doc.setFillColor(250, 250, 250);
      doc.setDrawColor(212, 212, 216);
    }
    doc.setLineWidth(0.2);
    doc.roundedRect(x + padX, cursorY - 1.5, innerW, 3.8, 0.9, 0.9, "FD");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(5.6);
    doc.setTextColor(24, 24, 27);
    doc.text(sanitizePdfText(copy.venueTag.trim()), x + padX + 1.2, cursorY + 1.1, {
      maxWidth: innerW - 2.4,
    });
    cursorY += 4.2;
  }

  // Reserve bottom space for Safety Box + Footer so instruction blocks never collide
  const footerTextY = y + CARD_H_MM - 2.0;
  const safetyLines: string[] = doc.splitTextToSize(sanitizePdfText(copy.safetyBody), innerW - 3.2);
  const maxSafetyLines = safetyLines.slice(0, 4);
  const safetyBoxH = 4.4 + maxSafetyLines.length * 2.25;
  const safetyBoxY = footerTextY - 3.0 - safetyBoxH;

  // 1. Got this Note?
  doc.setFont("helvetica", "bold");
  doc.setFontSize(6.2);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.receiverHeading).toUpperCase(), x + padX, cursorY);
  cursorY += 2.6;

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.7);
  doc.setTextColor(63, 63, 70);
  const recLines: string[] = doc.splitTextToSize(sanitizePdfText(copy.receiverBody), innerW);
  for (const line of recLines) {
    if (cursorY > safetyBoxY - 8) break;
    doc.text(line, x + padX, cursorY);
    cursorY += 2.4;
  }

  cursorY += 0.9;
  doc.setDrawColor(228, 228, 231);
  doc.line(x + padX, cursorY, x + CARD_W_MM - padX, cursorY);
  cursorY += 2.7;

  // 2. Drop your own Note
  if (cursorY < safetyBoxY - 4) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.2);
    doc.setTextColor(9, 9, 11);
    doc.text(sanitizePdfText(copy.senderHeading).toUpperCase(), x + padX, cursorY);
    cursorY += 2.6;

    doc.setFont("helvetica", "normal");
    doc.setFontSize(5.7);
    doc.setTextColor(63, 63, 70);
    const sendLines: string[] = doc.splitTextToSize(sanitizePdfText(copy.senderBody), innerW);
    for (const line of sendLines) {
      if (cursorY > safetyBoxY - 1.5) break;
      doc.text(line, x + padX, cursorY);
      cursorY += 2.4;
    }
  }

  // Safety Notice Box
  if (colorMode === "ink-saver") {
    doc.setFillColor(255, 241, 242);
    doc.setDrawColor(253, 164, 175);
  } else {
    doc.setFillColor(250, 250, 250);
    doc.setDrawColor(161, 161, 170);
  }
  doc.setLineWidth(0.24);
  doc.roundedRect(x + padX, safetyBoxY, innerW, safetyBoxH, 1.2, 1.2, "FD");

  doc.setFont("helvetica", "bold");
  doc.setFontSize(5.7);
  doc.setTextColor(9, 9, 11);
  doc.text(sanitizePdfText(copy.safetyHeading).toUpperCase(), x + padX + 1.5, safetyBoxY + 2.8, {
    maxWidth: innerW - 3.0,
  });

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.3);
  doc.setTextColor(63, 63, 70);
  doc.text(maxSafetyLines, x + padX + 1.5, safetyBoxY + 5.2);

  // Footer note
  doc.setDrawColor(228, 228, 231);
  doc.setLineWidth(0.2);
  doc.line(x + padX, footerTextY - 2.3, x + CARD_W_MM - padX, footerTextY - 2.3);

  doc.setFont("helvetica", "normal");
  doc.setFontSize(5.1);
  doc.setTextColor(113, 113, 122);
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
    pages.forEach((pageIndices, pageIdx) => {
      if (pageIdx > 0) doc.addPage();
      const suffix = pages.length > 1 ? ` · Page ${pageIdx + 1}/${pages.length}` : "";
      drawA4SheetHeader(
        doc,
        `FOLDABLE MINI TAROT DROPCODE CARDS (90 x 75 MM · ${pageIndices.length} CARDS${suffix})`,
        `Cut outer dashed border · Fold center spine · ${hostLabel}`,
        PRINT_GEOMETRY.FOLD_LEFT_MM,
      );

      pageIndices.forEach((cardIdx, pos) => {
        const col = pos % PRINT_GEOMETRY.FOLD_COLS;
        const row = Math.floor(pos / PRINT_GEOMETRY.FOLD_COLS);
        const stripX =
          PRINT_GEOMETRY.FOLD_LEFT_MM +
          col * (PRINT_GEOMETRY.FOLD_W_MM + PRINT_GEOMETRY.FOLD_GAP_X_MM);
        const stripY =
          PRINT_GEOMETRY.FOLD_TOP_MM +
          row * (PRINT_GEOMETRY.FOLD_H_MM + PRINT_GEOMETRY.FOLD_GAP_Y_MM);

        drawMiniTarotFront(doc, stripX, stripY, {
          hostLabel,
          colorMode,
          showCenterHint,
          copy,
          withCutBorder: false,
        });
        drawMiniTarotBack(doc, stripX + PRINT_GEOMETRY.CARD_W_MM, stripY, cardIdx + 1, {
          hostLabel,
          colorMode,
          copy,
          withCutBorder: false,
        });

        // Outer cut border & center fold line
        drawDashedRect(
          doc,
          stripX,
          stripY,
          PRINT_GEOMETRY.FOLD_W_MM,
          PRINT_GEOMETRY.FOLD_H_MM,
          [130, 130, 140],
          0.28,
        );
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
      });
    });

    const blob = doc.output("blob");
    triggerBlobDownload(blob, "dropnote-dropcode-cards-foldable-a4.pdf");
    return;
  }

  const pages = chunkArray(indices, PRINT_GEOMETRY.DUPLEX_PER_PAGE);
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
        `FRONT SIDE · MINI TAROT DROPCODE CARDS (45 x 75 MM · ${pageIndices.length} CARDS${suffix})`,
        `Keep O donut top-left · Cut dashed lines · ${hostLabel}`,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
      );

      pageIndices.forEach((_, pos) => {
        const col = pos % PRINT_GEOMETRY.DUPLEX_COLS;
        const row = Math.floor(pos / PRINT_GEOMETRY.DUPLEX_COLS);
        const x =
          PRINT_GEOMETRY.DUPLEX_LEFT_MM +
          col * (PRINT_GEOMETRY.CARD_W_MM + PRINT_GEOMETRY.DUPLEX_GAP_X_MM);
        const y =
          PRINT_GEOMETRY.DUPLEX_TOP_MM +
          row * (PRINT_GEOMETRY.CARD_H_MM + PRINT_GEOMETRY.DUPLEX_GAP_Y_MM);

        drawMiniTarotFront(doc, x, y, {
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
        `BACK SIDE · MINI TAROT GUIDE (4-COL MIRRORED${suffix})`,
        `Duplex long-edge flip · Aligned behind Front · ${hostLabel}`,
        PRINT_GEOMETRY.DUPLEX_LEFT_MM,
      );

      const mirrored = mirrorRowsForDuplex(pageIndices, PRINT_GEOMETRY.DUPLEX_COLS);
      mirrored.forEach((cardIdx, pos) => {
        const col = pos % PRINT_GEOMETRY.DUPLEX_COLS;
        const row = Math.floor(pos / PRINT_GEOMETRY.DUPLEX_COLS);
        const x =
          PRINT_GEOMETRY.DUPLEX_LEFT_MM +
          col * (PRINT_GEOMETRY.CARD_W_MM + PRINT_GEOMETRY.DUPLEX_GAP_X_MM);
        const y =
          PRINT_GEOMETRY.DUPLEX_TOP_MM +
          row * (PRINT_GEOMETRY.CARD_H_MM + PRINT_GEOMETRY.DUPLEX_GAP_Y_MM);

        if (cardIdx !== null) {
          drawMiniTarotBack(doc, x, y, cardIdx + 1, {
            hostLabel,
            colorMode,
            copy,
            withCutBorder: true,
          });
        } else {
          drawDashedRect(
            doc,
            x,
            y,
            PRINT_GEOMETRY.CARD_W_MM,
            PRINT_GEOMETRY.CARD_H_MM,
            [228, 228, 231],
            0.22,
          );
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

  // Top edge ink-saver pastel bar
  drawPastelAccentBar(doc, 0, 0, PRINT_GEOMETRY.A4_WIDTH_MM, 3.2, colorMode);

  // Brand row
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

  // Optional QR code box strictly encoding root website URL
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

  // 3 Steps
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

  // Safety banner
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
