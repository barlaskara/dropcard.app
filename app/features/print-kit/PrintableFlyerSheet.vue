<script setup lang="ts">
import { computed } from "vue";
import { Scissors, ShieldCheck } from "lucide-vue-next";
import QRCodeView from "~/components/matchbox/QRCodeView.vue";
import MiniTarotCardBack from "./MiniTarotCardBack.vue";
import MiniTarotCardFront from "./MiniTarotCardFront.vue";
import {
  FRONT_QR_DEFAULT_MM,
  TEXT_SCALE_FACTORS,
  createDefaultCardVisibility,
  createDefaultFlyerVisibility,
  type CardColorMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type FlyerCopy,
  type FlyerVisibility,
  type TextScale,
} from "./types";

const props = withDefaults(
  defineProps<{
    appOrigin: string;
    hostLabel: string;
    colorMode: CardColorMode;
    flyerCopy: FlyerCopy;
    cardCopy: DropCodeCardCopy;
    flyerVisibility?: FlyerVisibility;
    cardVisibility?: CardVisibility;
    textScale?: TextScale;
    frontQrSizeMm?: number;
    qrDataUrl?: string | null;
  }>(),
  {
    flyerVisibility: () => createDefaultFlyerVisibility(),
    cardVisibility: () => createDefaultCardVisibility(),
    textScale: "standard",
    frontQrSizeMm: FRONT_QR_DEFAULT_MM,
    qrDataUrl: null,
  },
);

const scale = computed(() => TEXT_SCALE_FACTORS[props.textScale]);

function rem(base: number): string {
  return `${(base * scale.value).toFixed(3)}rem`;
}
</script>

<template>
  <article
    class="print-sheet mx-auto w-full max-w-[210mm] overflow-hidden rounded-2xl border border-border bg-white text-zinc-950 shadow-soft print:max-w-none print:rounded-none"
  >
    <!-- Top Ink-Saver Pastel Bar -->
    <template v-if="flyerVisibility.accentBar">
      <div
        v-if="colorMode === 'ink-saver'"
        aria-hidden="true"
        class="grid h-2.5 w-full grid-cols-4"
      >
        <span class="bg-[#67e8f9]" />
        <span class="bg-[#93c5fd]" />
        <span class="bg-[#6ee7b7]" />
        <span class="bg-[#fda4af]" />
      </div>
      <div v-else aria-hidden="true" class="h-1.5 w-full bg-zinc-950" />
    </template>

    <div class="p-6 sm:p-10 print:p-0">
      <!-- Masthead -->
      <header
        class="flex flex-col gap-6 border-b-2 border-zinc-950 pb-6 sm:flex-row sm:items-start sm:justify-between print:flex-row print:items-start print:justify-between"
      >
        <div class="flex-1 space-y-2.5">
          <div class="flex flex-wrap items-center gap-2.5">
            <!-- 4-dot pastel brand badge -->
            <span
              v-if="flyerVisibility.brandIcon"
              :class="[
                'inline-grid size-9 shrink-0 grid-cols-2 place-items-center rounded-xl border p-1.5',
                colorMode === 'ink-saver'
                  ? 'border-rose-300 bg-[#fff7ed]'
                  : 'border-zinc-900 bg-white',
              ]"
              aria-hidden="true"
            >
              <span
                :class="[
                  'size-2 rounded-full border-2',
                  colorMode === 'ink-saver' ? 'border-cyan-600' : 'border-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-2 rounded-full',
                  colorMode === 'ink-saver' ? 'bg-blue-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-2 rounded-full',
                  colorMode === 'ink-saver' ? 'bg-emerald-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-2 rounded-full',
                  colorMode === 'ink-saver' ? 'bg-rose-500' : 'bg-zinc-900',
                ]"
              />
            </span>
            <span class="font-display text-sm font-bold uppercase tracking-[0.22em] text-zinc-900">
              DropNote
            </span>
            <span class="text-zinc-400">·</span>
            <span class="font-display text-lg font-extrabold tracking-tight text-zinc-950">
              {{ hostLabel }}
            </span>
            <template v-if="flyerVisibility.venueLine && flyerCopy.venueLine.trim()">
              <span class="text-zinc-400">·</span>
              <span
                :class="[
                  'rounded-md border px-2 py-0.5 text-xs font-semibold uppercase tracking-wider',
                  colorMode === 'ink-saver'
                    ? 'border-sky-300 bg-sky-50/70 text-zinc-800'
                    : 'border-zinc-300 bg-zinc-50 text-zinc-800',
                ]"
              >
                {{ flyerCopy.venueLine.trim() }}
              </span>
            </template>
          </div>

          <h2
            class="font-display leading-[1.08] font-bold tracking-tight text-zinc-950"
            :style="{ fontSize: rem(2.0) }"
          >
            {{ flyerCopy.headline }}
          </h2>
          <p
            v-if="flyerVisibility.subline && flyerCopy.subline.trim()"
            class="max-w-lg leading-relaxed text-zinc-700"
            :style="{ fontSize: rem(0.875) }"
          >
            {{ flyerCopy.subline }}
          </p>
        </div>

        <div
          v-if="flyerVisibility.qr"
          class="flex shrink-0 flex-col items-center gap-1.5 rounded-xl border border-zinc-300 bg-zinc-50 p-3 text-center"
        >
          <QRCodeView :value="appOrigin" :size="112" :label="`Open ${hostLabel}`" />
          <p
            v-if="flyerVisibility.qrCaption && flyerCopy.qrCaption.trim()"
            class="text-[10px] font-bold uppercase tracking-wider text-zinc-900"
          >
            {{ flyerCopy.qrCaption.trim() }}
          </p>
          <p class="font-mono text-[10px] font-bold text-zinc-900">
            {{ hostLabel }}
          </p>
        </div>
      </header>

      <!-- 3 Steps How It Works -->
      <section v-if="flyerVisibility.steps || flyerVisibility.howItWorksLabel" class="border-b border-zinc-200 py-5">
        <p
          v-if="flyerVisibility.howItWorksLabel && flyerCopy.howItWorksLabel.trim()"
          class="font-display mb-3 text-xs font-bold uppercase tracking-[0.18em] text-zinc-500"
        >
          {{ flyerCopy.howItWorksLabel }}
        </p>
        <div
          v-if="flyerVisibility.steps"
          class="grid grid-cols-1 gap-4 sm:grid-cols-3 print:grid-cols-3"
        >
          <div
            v-for="(step, idx) in [
              { title: flyerCopy.step1Title, body: flyerCopy.step1Body, accent: 'border-t-[#67e8f9]' },
              { title: flyerCopy.step2Title, body: flyerCopy.step2Body, accent: 'border-t-[#93c5fd]' },
              { title: flyerCopy.step3Title, body: flyerCopy.step3Body, accent: 'border-t-[#fda4af]' },
            ]"
            :key="`step-${idx}`"
            :class="[
              'space-y-1.5 rounded-xl border border-zinc-200 p-4',
              colorMode === 'ink-saver' ? `border-t-4 ${step.accent}` : '',
            ]"
          >
            <p
              class="font-display font-bold text-zinc-950"
              :style="{ fontSize: rem(1.0) }"
            >
              {{ step.title }}
            </p>
            <p
              class="leading-relaxed text-zinc-700"
              :style="{ fontSize: rem(0.75) }"
            >
              {{ step.body }}
            </p>
          </div>
        </div>
      </section>

      <!-- Age & Safety Assurance Banner -->
      <section v-if="flyerVisibility.safetyLine && flyerCopy.safetyLine.trim()" class="py-4">
        <div
          :class="[
            'flex items-start gap-2.5 rounded-xl border px-4 py-3 leading-relaxed text-zinc-800',
            colorMode === 'ink-saver'
              ? 'border-rose-300 bg-rose-50/50'
              : 'border-zinc-300 bg-zinc-50',
          ]"
          :style="{ fontSize: rem(0.75) }"
        >
          <ShieldCheck class="mt-0.5 size-4 shrink-0 text-zinc-900" aria-hidden="true" />
          <p>{{ flyerCopy.safetyLine }}</p>
        </div>
      </section>

      <!-- Optional Cut-Out Foldable Starter Card (90 × 75 mm -> folds to 45 × 75 mm Mini Tarot) -->
      <section v-if="flyerVisibility.starterCard" class="border-t border-zinc-200 pt-5">
        <div class="mb-3 flex flex-wrap items-center justify-between gap-2 text-xs text-zinc-600">
          <span class="font-display inline-flex items-center gap-1.5 font-bold uppercase tracking-[0.16em] text-zinc-800">
            <Scissors class="size-3.5" aria-hidden="true" />
            {{ flyerCopy.starterCardLabel }}
          </span>
          <span class="text-[11px] text-zinc-500">
            {{ flyerCopy.starterCardHint }}
          </span>
        </div>

        <div class="overflow-x-auto pb-1 print:overflow-visible">
          <div class="mx-auto flex h-[75mm] w-[90mm] border border-dashed border-zinc-500 bg-white box-border">
            <MiniTarotCardFront
              :host-label="hostLabel"
              :color-mode="colorMode"
              :copy="cardCopy"
              :visibility="cardVisibility"
              :text-scale="textScale"
              :front-qr-size-mm="frontQrSizeMm"
              :qr-data-url="qrDataUrl"
            />
            <div class="border-l border-dashed border-zinc-400">
              <MiniTarotCardBack
                :card-number="1"
                :host-label="hostLabel"
                :color-mode="colorMode"
                :copy="cardCopy"
                :visibility="cardVisibility"
                :text-scale="textScale"
              />
            </div>
          </div>
        </div>
      </section>

      <footer
        v-else
        class="flex items-center justify-between border-t border-zinc-200 pt-4 text-xs text-zinc-500"
      >
        <span>{{ flyerCopy.footerTagline }}</span>
        <span class="font-mono font-semibold text-zinc-700">{{ hostLabel }}</span>
      </footer>
    </div>
  </article>
</template>
