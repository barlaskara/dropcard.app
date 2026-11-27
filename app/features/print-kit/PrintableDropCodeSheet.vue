<script setup lang="ts">
import { computed } from "vue";
import MiniTarotCardBack from "./MiniTarotCardBack.vue";
import MiniTarotCardFront from "./MiniTarotCardFront.vue";
import {
  PRINT_GEOMETRY,
  chunkArray,
  mirrorRowsForDuplex,
  type CardColorMode,
  type CardSideMode,
  type DropCodeCardCopy,
} from "./types";

const props = withDefaults(
  defineProps<{
    count: number;
    sideMode: CardSideMode;
    colorMode: CardColorMode;
    showCenterHint?: boolean;
    hostLabel: string;
    copy: DropCodeCardCopy;
  }>(),
  {
    showCenterHint: true,
  },
);

const indices = computed(() => Array.from({ length: props.count }, (_, i) => i));

const duplexPages = computed(() =>
  chunkArray(indices.value, PRINT_GEOMETRY.DUPLEX_PER_PAGE).map((pageIndices) => ({
    front: pageIndices,
    back: mirrorRowsForDuplex(pageIndices, PRINT_GEOMETRY.DUPLEX_COLS),
  })),
);

const foldablePages = computed(() =>
  chunkArray(indices.value, PRINT_GEOMETRY.FOLD_PER_PAGE),
);

const showFront = computed(
  () => props.sideMode === "both" || props.sideMode === "front",
);
const showBack = computed(
  () => props.sideMode === "both" || props.sideMode === "back",
);
</script>

<template>
  <div class="space-y-6 print:space-y-0">
    <!-- FOLDABLE MINI TAROT STRIPS (90 × 75 mm -> fold down center to 45 × 75 mm) -->
    <template v-if="sideMode === 'foldable'">
      <section
        v-for="(pageIndices, pageIdx) in foldablePages"
        :key="`fold-page-${pageIdx}`"
        :class="[
          'print-sheet mx-auto w-full max-w-[210mm] rounded-2xl border border-border bg-white p-5 sm:p-7 text-zinc-950 shadow-soft print:max-w-none print:p-0',
          pageIdx > 0 ? 'print:break-before-page' : '',
        ]"
      >
        <div
          class="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 print:mb-[3.5mm]"
        >
          <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
            Foldable Mini Tarot DropCode Cards (90 × 75 mm · {{ pageIndices.length }} cards{{
              foldablePages.length > 1
                ? ` · Page ${pageIdx + 1}/${foldablePages.length}`
                : ""
            }})
          </span>
          <span>
            Cut outer dashed lines · Fold down center spine · {{ hostLabel }}
          </span>
        </div>

        <div class="overflow-x-auto pb-1 print:overflow-visible">
          <div class="mx-auto grid w-fit grid-cols-[repeat(2,90mm)] gap-x-[6mm] gap-y-[5mm]">
            <div
              v-for="idx in pageIndices"
              :key="`fold-${idx}`"
              class="box-border flex h-[75mm] w-[90mm] break-inside-avoid border border-dashed border-zinc-400 bg-white"
            >
              <MiniTarotCardFront
                :host-label="hostLabel"
                :color-mode="colorMode"
                :show-center-hint="showCenterHint"
                :copy="copy"
              />
              <div class="border-l border-dashed border-zinc-400">
                <MiniTarotCardBack
                  :card-number="idx + 1"
                  :host-label="hostLabel"
                  :color-mode="colorMode"
                  :copy="copy"
                />
              </div>
            </div>
          </div>
        </div>
      </section>
    </template>

    <!-- DUPLEX A4 SHEETS (4 cols × 3 rows = 12 Mini Tarot 45 × 75 mm cards per sheet) -->
    <template v-else>
      <template
        v-for="(page, pageIdx) in duplexPages"
        :key="`duplex-page-${pageIdx}`"
      >
        <section
          v-if="showFront"
          :class="[
            'print-sheet mx-auto w-full max-w-[210mm] rounded-2xl border border-border bg-white p-5 sm:p-7 text-zinc-950 shadow-soft print:max-w-none print:p-0',
            pageIdx > 0 ? 'print:break-before-page' : '',
          ]"
        >
          <div
            class="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 print:mb-[3.5mm]"
          >
            <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
              Front Side · Mini Tarot DropCode Cards (45 × 75 mm · {{ page.front.length }} cards{{
                duplexPages.length > 1
                  ? ` · Page ${pageIdx + 1}/${duplexPages.length}`
                  : ""
              }})
            </span>
            <span>
              Keep ○ Donut Top-Left · Cut dashed lines · {{ hostLabel }}
            </span>
          </div>

          <div class="overflow-x-auto pb-1 print:overflow-visible">
            <div class="mx-auto grid w-fit grid-cols-[repeat(4,45mm)] gap-x-[3mm] gap-y-[5mm]">
              <div
                v-for="idx in page.front"
                :key="`front-${idx}`"
                class="box-border break-inside-avoid border border-dashed border-zinc-400 bg-white"
              >
                <MiniTarotCardFront
                  :host-label="hostLabel"
                  :color-mode="colorMode"
                  :show-center-hint="showCenterHint"
                  :copy="copy"
                />
              </div>
            </div>
          </div>
        </section>

        <section
          v-if="showBack"
          :class="[
            'print-sheet mx-auto w-full max-w-[210mm] rounded-2xl border border-border bg-white p-5 sm:p-7 text-zinc-950 shadow-soft print:max-w-none print:p-0',
            showFront || pageIdx > 0 ? 'print:break-before-page' : '',
          ]"
        >
          <div
            class="mb-3 flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-500 print:mb-[3.5mm]"
          >
            <span class="font-display font-bold uppercase tracking-wider text-zinc-800">
              Back Side · Mini Tarot Instructions (4-Col Mirrored for A4 Duplex Flip{{
                duplexPages.length > 1
                  ? ` · Page ${pageIdx + 1}/${duplexPages.length}`
                  : ""
              }})
            </span>
            <span>
              Print on back of Front sheet · Long-edge flip · {{ hostLabel }}
            </span>
          </div>

          <div class="overflow-x-auto pb-1 print:overflow-visible">
            <div class="mx-auto grid w-fit grid-cols-[repeat(4,45mm)] gap-x-[3mm] gap-y-[5mm]">
              <template v-for="(idx, pos) in page.back" :key="`back-slot-${pos}`">
                <div
                  v-if="idx !== null"
                  class="box-border break-inside-avoid border border-dashed border-zinc-300 bg-white"
                >
                  <MiniTarotCardBack
                    :card-number="idx + 1"
                    :host-label="hostLabel"
                    :color-mode="colorMode"
                    :copy="copy"
                  />
                </div>
                <div
                  v-else
                  aria-hidden="true"
                  class="box-border h-[75mm] w-[45mm] border border-dashed border-zinc-200/70"
                />
              </template>
            </div>
          </div>
        </section>
      </template>
    </template>
  </div>
</template>
