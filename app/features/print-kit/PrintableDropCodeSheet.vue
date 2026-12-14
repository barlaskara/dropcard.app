<script setup lang="ts">
import { computed } from "vue";
import MiniTarotCardBack from "./MiniTarotCardBack.vue";
import MiniTarotCardFront from "./MiniTarotCardFront.vue";
import {
  FRONT_QR_DEFAULT_MM,
  PRINT_GEOMETRY,
  chunkArray,
  createDefaultCardVisibility,
  createDefaultSheetCopy,
  formatTemplate,
  getDuplexCardRects,
  getDuplexCutLines,
  getFoldableCutLines,
  getFoldableStripRects,
  mirrorRowsForDuplex,
  type CardColorMode,
  type CardRectMm,
  type CardSideMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type PrintLocale,
  type SheetCopy,
  type TextScale,
} from "./types";

const props = withDefaults(
  defineProps<{
    count: number;
    sideMode: CardSideMode;
    colorMode: CardColorMode;
    showCenterHint?: boolean;
    hostLabel: string;
    copy: DropCodeCardCopy;
    locale?: PrintLocale;
    sheetCopy?: SheetCopy;
    visibility?: CardVisibility;
    textScale?: TextScale;
    frontQrSizeMm?: number;
    qrDataUrl?: string | null;
  }>(),
  {
    showCenterHint: true,
    locale: "en",
    sheetCopy: () => createDefaultSheetCopy("en"),
    visibility: () => createDefaultCardVisibility(),
    textScale: "standard",
    frontQrSizeMm: FRONT_QR_DEFAULT_MM,
    qrDataUrl: null,
  },
);

const indices = computed(() => Array.from({ length: props.count }, (_, i) => i));
const fullDuplexRects = getDuplexCardRects(PRINT_GEOMETRY.DUPLEX_PER_PAGE);
const duplexCutLines = getDuplexCutLines();
const foldableCutLines = getFoldableCutLines();

const duplexPages = computed(() =>
  chunkArray(indices.value, PRINT_GEOMETRY.DUPLEX_PER_PAGE).map((pageIndices) => ({
    front: pageIndices.map((idx, pos) => ({
      cardIndex: idx,
      rect: fullDuplexRects[pos]!,
    })),
    back: mirrorRowsForDuplex(pageIndices, PRINT_GEOMETRY.DUPLEX_COLS)
      .map((cardIndex, pos) =>
        cardIndex !== null
          ? { cardIndex, rect: fullDuplexRects[pos]! }
          : null,
      )
      .filter((entry): entry is { cardIndex: number; rect: CardRectMm } => entry !== null),
  })),
);

const foldablePages = computed(() =>
  chunkArray(indices.value, PRINT_GEOMETRY.FOLD_PER_PAGE).map((pageIndices) => {
    const rects = getFoldableStripRects(pageIndices.length);
    return pageIndices.map((cardIndex, pos) => ({
      cardIndex,
      rect: rects[pos]!,
    }));
  }),
);

const showFront = computed(
  () => props.sideMode === "both" || props.sideMode === "front",
);
const showBack = computed(
  () => props.sideMode === "both" || props.sideMode === "back",
);

const cropOff = PRINT_GEOMETRY.CROP_OFFSET_MM;
const cropLen = PRINT_GEOMETRY.CROP_LENGTH_MM;

function formatPageSuffix(pageIdx: number, total: number): string {
  if (total <= 1) return "";
  return formatTemplate(props.sheetCopy.pageSuffix, {
    page: pageIdx + 1,
    total,
  });
}

function formatFoldableHeader(count: number, pageIdx: number, total: number): string {
  return formatTemplate(props.sheetCopy.foldableTitle, {
    count,
    pageSuffix: formatPageSuffix(pageIdx, total),
  });
}

function formatFoldableMeta(): string {
  return formatTemplate(props.sheetCopy.foldableMeta, { host: props.hostLabel });
}

function formatFrontHeader(count: number, pageIdx: number, total: number): string {
  return formatTemplate(props.sheetCopy.frontTitle, {
    count,
    pageSuffix: formatPageSuffix(pageIdx, total),
  });
}

function formatBackHeader(pageIdx: number, total: number): string {
  return formatTemplate(props.sheetCopy.backTitle, {
    pageSuffix: formatPageSuffix(pageIdx, total),
  });
}

function formatDuplexMeta(): string {
  return formatTemplate(props.sheetCopy.duplexMeta, { host: props.hostLabel });
}
</script>

<template>
  <div class="space-y-6 print:space-y-0">
    <!-- FOLDABLE MINI TAROT STRIPS (90 × 75 mm -> fold down center spine to 45 × 75 mm) -->
    <template v-if="sideMode === 'foldable'">
      <div
        v-for="(pageEntries, pageIdx) in foldablePages"
        :key="`fold-page-${pageIdx}`"
        :class="[
          'overflow-x-auto pb-1 print:overflow-visible',
          pageIdx > 0 ? 'print:break-before-page' : '',
        ]"
      >
        <section
          class="print-sheet-exact relative mx-auto h-[297mm] w-[210mm] shrink-0 overflow-hidden rounded-2xl border border-border bg-white text-zinc-950 shadow-soft"
        >
          <!-- Fixed header strictly inside top 28 mm margin (never pushes cards) -->
          <div
            v-if="visibility.sheetHeader"
            class="absolute top-[9.5mm] right-[11mm] left-[11mm] flex items-center justify-between gap-2 border-b border-zinc-200 pb-[1.5mm] text-[7pt] leading-none text-zinc-500 whitespace-nowrap"
          >
            <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
              {{ formatFoldableHeader(pageEntries.length, pageIdx, foldablePages.length) }}
            </span>
            <span>{{ formatFoldableMeta() }}</span>
          </div>

          <!-- Exact card slots positioned at canonical mm coordinates -->
          <div
            v-for="entry in pageEntries"
            :key="`fold-card-${entry.cardIndex}`"
            class="absolute flex"
            :style="{
              left: `${entry.rect.x}mm`,
              top: `${entry.rect.y}mm`,
              width: `${entry.rect.w}mm`,
              height: `${entry.rect.h}mm`,
            }"
          >
            <MiniTarotCardFront
              :host-label="hostLabel"
              :color-mode="colorMode"
              :show-center-hint="showCenterHint"
              :copy="copy"
              :visibility="visibility"
              :text-scale="textScale"
              :front-qr-size-mm="frontQrSizeMm"
              :qr-data-url="qrDataUrl"
            />
            <MiniTarotCardBack
              :card-number="entry.cardIndex + 1"
              :host-label="hostLabel"
              :color-mode="colorMode"
              :copy="copy"
              :visibility="visibility"
              :text-scale="textScale"
            />
          </div>

          <!-- Precision SVG cut outlines, spine lines, corner crop marks & edge trim ticks -->
          <svg
            aria-hidden="true"
            viewBox="0 0 210 297"
            class="pointer-events-none absolute inset-0 size-full"
          >
            <g v-if="visibility.edgeTrimTicks" stroke="#a1a1aa" stroke-width="0.2">
              <template v-for="vx in foldableCutLines.verticalCuts" :key="`fv-${vx}`">
                <line :x1="vx" y1="18.5" :x2="vx" y2="24" />
                <line :x1="vx" y1="273" :x2="vx" y2="278.5" />
              </template>
              <template v-for="hy in foldableCutLines.horizontalCuts" :key="`fh-${hy}`">
                <line x1="2.5" :y1="hy" x2="7" :y2="hy" />
                <line x1="203" :y1="hy" x2="207.5" :y2="hy" />
              </template>
            </g>

            <g v-for="entry in pageEntries" :key="`fold-marks-${entry.cardIndex}`">
              <!-- Outer dashed cut border & center fold line -->
              <rect
                v-if="visibility.cutBorder"
                :x="entry.rect.x"
                :y="entry.rect.y"
                :width="entry.rect.w"
                :height="entry.rect.h"
                fill="none"
                stroke="#82828c"
                stroke-width="0.25"
                stroke-dasharray="1.4 1.3"
              />
              <line
                :x1="entry.rect.x + PRINT_GEOMETRY.CARD_W_MM"
                :y1="entry.rect.y"
                :x2="entry.rect.x + PRINT_GEOMETRY.CARD_W_MM"
                :y2="entry.rect.y + entry.rect.h"
                stroke="#a1a1aa"
                stroke-width="0.24"
                stroke-dasharray="1.2 1.2"
              />
              <!-- Corner crop marks -->
              <g v-if="visibility.cropMarks" stroke="#71717a" stroke-width="0.22">
                <line
                  :x1="entry.rect.x - cropOff - cropLen"
                  :y1="entry.rect.y"
                  :x2="entry.rect.x - cropOff"
                  :y2="entry.rect.y"
                />
                <line
                  :x1="entry.rect.x"
                  :y1="entry.rect.y - cropOff - cropLen"
                  :x2="entry.rect.x"
                  :y2="entry.rect.y - cropOff"
                />
                <line
                  :x1="entry.rect.x + entry.rect.w + cropOff"
                  :y1="entry.rect.y"
                  :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                  :y2="entry.rect.y"
                />
                <line
                  :x1="entry.rect.x + entry.rect.w"
                  :y1="entry.rect.y - cropOff - cropLen"
                  :x2="entry.rect.x + entry.rect.w"
                  :y2="entry.rect.y - cropOff"
                />
                <line
                  :x1="entry.rect.x - cropOff - cropLen"
                  :y1="entry.rect.y + entry.rect.h"
                  :x2="entry.rect.x - cropOff"
                  :y2="entry.rect.y + entry.rect.h"
                />
                <line
                  :x1="entry.rect.x"
                  :y1="entry.rect.y + entry.rect.h + cropOff"
                  :x2="entry.rect.x"
                  :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                />
                <line
                  :x1="entry.rect.x + entry.rect.w + cropOff"
                  :y1="entry.rect.y + entry.rect.h"
                  :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                  :y2="entry.rect.y + entry.rect.h"
                />
                <line
                  :x1="entry.rect.x + entry.rect.w"
                  :y1="entry.rect.y + entry.rect.h + cropOff"
                  :x2="entry.rect.x + entry.rect.w"
                  :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                />
              </g>
            </g>
          </svg>
        </section>
      </div>
    </template>

    <!-- 1:1 SYMMETRIC DUPLEX A4 SHEETS (4 cols × 3 rows = 12 cards/page, symmetric 9 mm X / 28 mm Y margins) -->
    <template v-else>
      <template v-for="(page, pageIdx) in duplexPages" :key="`duplex-page-${pageIdx}`">
        <!-- FRONT SHEET -->
        <div
          v-if="showFront"
          :class="[
            'overflow-x-auto pb-1 print:overflow-visible',
            pageIdx > 0 ? 'print:break-before-page' : '',
          ]"
        >
          <section
            class="print-sheet-exact relative mx-auto h-[297mm] w-[210mm] shrink-0 overflow-hidden rounded-2xl border border-border bg-white text-zinc-950 shadow-soft"
          >
            <div
              v-if="visibility.sheetHeader"
              class="absolute top-[9.5mm] right-[9mm] left-[9mm] flex items-center justify-between gap-2 border-b border-zinc-200 pb-[1.5mm] text-[7pt] leading-none text-zinc-500 whitespace-nowrap"
            >
              <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
                {{ formatFrontHeader(page.front.length, pageIdx, duplexPages.length) }}
              </span>
              <span>{{ formatDuplexMeta() }}</span>
            </div>

            <div
              v-for="entry in page.front"
              :key="`front-card-${entry.cardIndex}`"
              class="absolute"
              :style="{
                left: `${entry.rect.x}mm`,
                top: `${entry.rect.y}mm`,
                width: `${entry.rect.w}mm`,
                height: `${entry.rect.h}mm`,
              }"
            >
              <MiniTarotCardFront
                :host-label="hostLabel"
                :color-mode="colorMode"
                :show-center-hint="showCenterHint"
                :copy="copy"
                :visibility="visibility"
                :text-scale="textScale"
                :front-qr-size-mm="frontQrSizeMm"
                :qr-data-url="qrDataUrl"
              />
            </div>

            <svg
              aria-hidden="true"
              viewBox="0 0 210 297"
              class="pointer-events-none absolute inset-0 size-full"
            >
              <!-- Outer A4 margin trim ticks inside 9 mm X and 28 mm Y margins -->
              <g v-if="visibility.edgeTrimTicks" stroke="#a1a1aa" stroke-width="0.2">
                <template v-for="vx in duplexCutLines.verticalCuts" :key="`dfv-${vx}`">
                  <line :x1="vx" y1="18.5" :x2="vx" y2="24" />
                  <line :x1="vx" y1="273" :x2="vx" y2="278.5" />
                </template>
                <template v-for="hy in duplexCutLines.horizontalCuts" :key="`dfh-${hy}`">
                  <line x1="2.5" :y1="hy" x2="6.8" :y2="hy" />
                  <line x1="203.2" :y1="hy" x2="207.5" :y2="hy" />
                </template>
              </g>

              <g v-for="entry in page.front" :key="`front-marks-${entry.cardIndex}`">
                <rect
                  v-if="visibility.cutBorder"
                  :x="entry.rect.x"
                  :y="entry.rect.y"
                  :width="entry.rect.w"
                  :height="entry.rect.h"
                  fill="none"
                  stroke="#9ca3af"
                  stroke-width="0.24"
                  stroke-dasharray="1.4 1.3"
                />
                <g v-if="visibility.cropMarks" stroke="#71717a" stroke-width="0.22">
                  <line
                    :x1="entry.rect.x - cropOff - cropLen"
                    :y1="entry.rect.y"
                    :x2="entry.rect.x - cropOff"
                    :y2="entry.rect.y"
                  />
                  <line
                    :x1="entry.rect.x"
                    :y1="entry.rect.y - cropOff - cropLen"
                    :x2="entry.rect.x"
                    :y2="entry.rect.y - cropOff"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w + cropOff"
                    :y1="entry.rect.y"
                    :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                    :y2="entry.rect.y"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w"
                    :y1="entry.rect.y - cropOff - cropLen"
                    :x2="entry.rect.x + entry.rect.w"
                    :y2="entry.rect.y - cropOff"
                  />
                  <line
                    :x1="entry.rect.x - cropOff - cropLen"
                    :y1="entry.rect.y + entry.rect.h"
                    :x2="entry.rect.x - cropOff"
                    :y2="entry.rect.y + entry.rect.h"
                  />
                  <line
                    :x1="entry.rect.x"
                    :y1="entry.rect.y + entry.rect.h + cropOff"
                    :x2="entry.rect.x"
                    :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w + cropOff"
                    :y1="entry.rect.y + entry.rect.h"
                    :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                    :y2="entry.rect.y + entry.rect.h"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w"
                    :y1="entry.rect.y + entry.rect.h + cropOff"
                    :x2="entry.rect.x + entry.rect.w"
                    :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                  />
                </g>
              </g>
            </svg>
          </section>
        </div>

        <!-- BACK SHEET (1:1 Mirrored Coordinates matching Front Sheet) -->
        <div
          v-if="showBack"
          :class="[
            'overflow-x-auto pb-1 print:overflow-visible',
            showFront || pageIdx > 0 ? 'print:break-before-page' : '',
          ]"
        >
          <section
            class="print-sheet-exact relative mx-auto h-[297mm] w-[210mm] shrink-0 overflow-hidden rounded-2xl border border-border bg-white text-zinc-950 shadow-soft"
          >
            <div
              v-if="visibility.sheetHeader"
              class="absolute top-[9.5mm] right-[9mm] left-[9mm] flex items-center justify-between gap-2 border-b border-zinc-200 pb-[1.5mm] text-[7pt] leading-none text-zinc-500 whitespace-nowrap"
            >
              <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
                {{ formatBackHeader(pageIdx, duplexPages.length) }}
              </span>
              <span>{{ formatDuplexMeta() }}</span>
            </div>

            <div
              v-for="entry in page.back"
              :key="`back-card-${entry.cardIndex}`"
              class="absolute"
              :style="{
                left: `${entry.rect.x}mm`,
                top: `${entry.rect.y}mm`,
                width: `${entry.rect.w}mm`,
                height: `${entry.rect.h}mm`,
              }"
            >
              <MiniTarotCardBack
                :card-number="entry.cardIndex + 1"
                :host-label="hostLabel"
                :color-mode="colorMode"
                :copy="copy"
                :visibility="visibility"
                :text-scale="textScale"
              />
            </div>

            <svg
              aria-hidden="true"
              viewBox="0 0 210 297"
              class="pointer-events-none absolute inset-0 size-full"
            >
              <g v-if="visibility.edgeTrimTicks" stroke="#a1a1aa" stroke-width="0.2">
                <template v-for="vx in duplexCutLines.verticalCuts" :key="`dbv-${vx}`">
                  <line :x1="vx" y1="18.5" :x2="vx" y2="24" />
                  <line :x1="vx" y1="273" :x2="vx" y2="278.5" />
                </template>
                <template v-for="hy in duplexCutLines.horizontalCuts" :key="`dbh-${hy}`">
                  <line x1="2.5" :y1="hy" x2="6.8" :y2="hy" />
                  <line x1="203.2" :y1="hy" x2="207.5" :y2="hy" />
                </template>
              </g>

              <g v-for="entry in page.back" :key="`back-marks-${entry.cardIndex}`">
                <rect
                  v-if="visibility.cutBorder"
                  :x="entry.rect.x"
                  :y="entry.rect.y"
                  :width="entry.rect.w"
                  :height="entry.rect.h"
                  fill="none"
                  stroke="#9ca3af"
                  stroke-width="0.24"
                  stroke-dasharray="1.4 1.3"
                />
                <g v-if="visibility.cropMarks" stroke="#71717a" stroke-width="0.22">
                  <line
                    :x1="entry.rect.x - cropOff - cropLen"
                    :y1="entry.rect.y"
                    :x2="entry.rect.x - cropOff"
                    :y2="entry.rect.y"
                  />
                  <line
                    :x1="entry.rect.x"
                    :y1="entry.rect.y - cropOff - cropLen"
                    :x2="entry.rect.x"
                    :y2="entry.rect.y - cropOff"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w + cropOff"
                    :y1="entry.rect.y"
                    :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                    :y2="entry.rect.y"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w"
                    :y1="entry.rect.y - cropOff - cropLen"
                    :x2="entry.rect.x + entry.rect.w"
                    :y2="entry.rect.y - cropOff"
                  />
                  <line
                    :x1="entry.rect.x - cropOff - cropLen"
                    :y1="entry.rect.y + entry.rect.h"
                    :x2="entry.rect.x - cropOff"
                    :y2="entry.rect.y + entry.rect.h"
                  />
                  <line
                    :x1="entry.rect.x"
                    :y1="entry.rect.y + entry.rect.h + cropOff"
                    :x2="entry.rect.x"
                    :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w + cropOff"
                    :y1="entry.rect.y + entry.rect.h"
                    :x2="entry.rect.x + entry.rect.w + cropOff + cropLen"
                    :y2="entry.rect.y + entry.rect.h"
                  />
                  <line
                    :x1="entry.rect.x + entry.rect.w"
                    :y1="entry.rect.y + entry.rect.h + cropOff"
                    :x2="entry.rect.x + entry.rect.w"
                    :y2="entry.rect.y + entry.rect.h + cropOff + cropLen"
                  />
                </g>
              </g>
            </svg>
          </section>
        </div>
      </template>
    </template>
  </div>
</template>
