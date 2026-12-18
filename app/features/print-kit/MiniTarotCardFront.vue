<script setup lang="ts">
import { computed } from "vue";
import {
  FRONT_QR_DEFAULT_MM,
  TEXT_SCALE_FACTORS,
  clampFrontQrSizeMm,
  createDefaultCardVisibility,
  parseChatIdCells,
  type CardColorMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type TextScale,
} from "./types";

const props = withDefaults(
  defineProps<{
    hostLabel: string;
    colorMode: CardColorMode;
    showCenterHint?: boolean;
    copy: DropCodeCardCopy;
    visibility?: CardVisibility;
    textScale?: TextScale;
    frontQrSizeMm?: number;
    qrDataUrl?: string | null;
  }>(),
  {
    showCenterHint: true,
    visibility: () => createDefaultCardVisibility(),
    textScale: "standard",
    frontQrSizeMm: FRONT_QR_DEFAULT_MM,
    qrDataUrl: null,
  },
);

const effectiveCenterHint = computed(
  () => props.visibility.centerHint && props.showCenterHint,
);
const scale = computed(() => TEXT_SCALE_FACTORS[props.textScale]);
const clampedQrMm = computed(() => clampFrontQrSizeMm(props.frontQrSizeMm));
const chatIdCells = computed(() => parseChatIdCells(props.copy.frontChatIdValue));

function pt(base: number): string {
  return `${(base * scale.value).toFixed(2)}pt`;
}
</script>

<template>
  <div
    data-card-size="45x75mm"
    class="box-border flex h-[75mm] w-[45mm] shrink-0 flex-col overflow-hidden bg-white text-zinc-950 select-none"
  >
    <!-- Top 45x45mm: Pure white DropCode marker zone (unobstructed for OpenCV) -->
    <div class="relative h-[45mm] w-[45mm] shrink-0 bg-white">
      <!-- Top-Left Hollow Donut Orientation Anchor (9.2% diam, 5% inset, 46% inner hole) -->
      <div
        aria-hidden="true"
        class="absolute top-[5%] left-[5%] flex size-[9.2%] items-center justify-center rounded-full bg-zinc-950"
      >
        <div class="size-[46%] rounded-full bg-white" />
      </div>

      <!-- Top-Right Solid Circle -->
      <div
        aria-hidden="true"
        class="absolute top-[5%] right-[5%] size-[9.2%] rounded-full bg-zinc-950"
      />

      <!-- Bottom-Right Solid Circle -->
      <div
        aria-hidden="true"
        class="absolute right-[5%] bottom-[5%] size-[9.2%] rounded-full bg-zinc-950"
      />

      <!-- Bottom-Left Solid Circle -->
      <div
        aria-hidden="true"
        class="absolute bottom-[5%] left-[5%] size-[9.2%] rounded-full bg-zinc-950"
      />

      <!-- Faint center drawing guide box (22.5% inset -> 24.75 x 24.75 mm) -->
      <div
        v-if="effectiveCenterHint"
        aria-hidden="true"
        class="pointer-events-none absolute inset-[22.5%] border border-dashed border-zinc-200/80"
      />
    </div>

    <!-- 5.5mm Quiet Buffer below markers (with optional 6-digit Chat ID boxes just above colorful line) -->
    <div
      class="flex h-[5.5mm] w-full shrink-0 flex-col justify-end bg-white px-[2.3mm] pb-[0.55mm]"
    >
      <div
        v-if="visibility.frontChatIdBox"
        class="flex items-center gap-[1.2mm]"
        :class="copy.frontChatIdLabel.trim() ? 'justify-between' : 'justify-center'"
      >
        <span
          v-if="copy.frontChatIdLabel.trim()"
          class="min-w-0 truncate leading-none font-bold uppercase tracking-[0.04em] text-zinc-500"
          :style="{ fontSize: pt(4.4) }"
        >
          {{ copy.frontChatIdLabel.trim() }}
        </span>
        <div class="flex shrink-0 items-center gap-[0.65mm]" aria-label="6-digit Chat ID">
          <span
            v-for="(ch, idx) in chatIdCells"
            :key="`cid-${idx}`"
            class="flex size-[3.3mm] items-center justify-center rounded-[0.55mm] border-[0.2mm] border-zinc-300 bg-white font-mono leading-none font-bold text-zinc-900"
            :style="{ fontSize: pt(5.6) }"
          >
            {{ ch }}
          </span>
        </div>
      </div>
    </div>

    <!-- Bottom 24.5mm Caption, Website QR & Flip Cue Zone (outside marker square) -->
    <div class="flex min-h-0 flex-1 flex-col bg-white">
      <!-- Thin pastel accent bar (matches public/icon.svg) or monochrome rule -->
      <template v-if="visibility.accentBar">
        <div
          v-if="colorMode === 'ink-saver'"
          aria-hidden="true"
          class="grid h-[0.9mm] w-full shrink-0 grid-cols-4"
        >
          <span class="bg-[#67e8f9]" />
          <span class="bg-[#93c5fd]" />
          <span class="bg-[#6ee7b7]" />
          <span class="bg-[#fda4af]" />
        </div>
        <div v-else aria-hidden="true" class="h-[0.4mm] w-full shrink-0 bg-zinc-300" />
      </template>

      <!-- Layout WITH Front Website QR on the right next to hostLabel -->
      <div
        v-if="visibility.frontQr"
        class="flex min-h-0 flex-1 items-stretch justify-between gap-[1.6mm] px-[2.3mm] pt-[1.0mm] pb-[1.2mm]"
      >
        <div class="flex min-w-0 flex-1 flex-col justify-between">
          <div class="space-y-[0.3mm]">
            <div
              v-if="visibility.frontHeadline && (copy.frontHeadline.trim() || visibility.brandIcon)"
              class="flex items-center gap-[1.0mm]"
            >
              <!-- Tiny 4-dot DropNote emblem -->
              <span
                v-if="visibility.brandIcon"
                :class="[
                  'inline-grid size-[2.7mm] shrink-0 grid-cols-2 place-items-center rounded-[0.7mm] border p-[0.38mm]',
                  colorMode === 'ink-saver'
                    ? 'border-rose-300/80 bg-[#fff7ed]'
                    : 'border-zinc-400 bg-white',
                ]"
                aria-hidden="true"
              >
                <span
                  :class="[
                    'size-[0.6mm] rounded-full border',
                    colorMode === 'ink-saver' ? 'border-cyan-600' : 'border-zinc-900',
                  ]"
                />
                <span
                  :class="[
                    'size-[0.6mm] rounded-full',
                    colorMode === 'ink-saver' ? 'bg-blue-500' : 'bg-zinc-900',
                  ]"
                />
                <span
                  :class="[
                    'size-[0.6mm] rounded-full',
                    colorMode === 'ink-saver' ? 'bg-emerald-500' : 'bg-zinc-900',
                  ]"
                />
                <span
                  :class="[
                    'size-[0.6mm] rounded-full',
                    colorMode === 'ink-saver' ? 'bg-rose-500' : 'bg-zinc-900',
                  ]"
                />
              </span>
              <p
                v-if="copy.frontHeadline.trim()"
                class="font-display truncate leading-tight font-bold text-zinc-950"
                :style="{ fontSize: pt(6.1) }"
              >
                {{ copy.frontHeadline }}
              </p>
            </div>

            <p
              v-if="visibility.hostUrl"
              class="font-display truncate leading-[1.06] font-extrabold tracking-tight text-zinc-950"
              :style="{ fontSize: pt(8.1) }"
            >
              {{ hostLabel }}
            </p>

            <p
              v-if="visibility.venueTag && copy.venueTag.trim()"
              :class="[
                'inline-block max-w-full truncate rounded-[0.7mm] border px-[1.0mm] py-[0.12mm] leading-tight font-semibold',
                colorMode === 'ink-saver'
                  ? 'border-rose-200 bg-rose-50/50 text-zinc-800'
                  : 'border-zinc-300 bg-zinc-50 text-zinc-800',
              ]"
              :style="{ fontSize: pt(4.5) }"
            >
              {{ copy.venueTag.trim() }}
            </p>
          </div>

          <span
            v-if="visibility.frontSubline && copy.frontSubline.trim()"
            class="line-clamp-4 leading-[1.12] font-semibold text-zinc-700 break-words"
            :style="{ fontSize: pt(6.2) }"
          >
            {{ copy.frontSubline }}
          </span>
        </div>

        <!-- Right column: Small resizable Website QR + optional caption + Flip arrow -->
        <div class="flex shrink-0 flex-col items-end justify-between">
          <div class="flex flex-col items-center" :style="{ width: `${clampedQrMm}mm` }">
            <div
              class="flex items-center justify-center rounded-[0.7mm] border-[0.2mm] border-zinc-200 bg-white p-[0.3mm]"
              :style="{ width: `${clampedQrMm}mm`, height: `${clampedQrMm}mm` }"
            >
              <img
                v-if="qrDataUrl"
                :src="qrDataUrl"
                :alt="`QR code to ${hostLabel}`"
                class="size-full object-contain"
                style="image-rendering: pixelated"
              />
              <div
                v-else
                class="size-full rounded-[0.4mm] border border-dashed border-zinc-300 bg-zinc-50"
              />
            </div>
            <span
              v-if="visibility.frontQrCaption && copy.frontQrCaption.trim()"
              class="mt-[0.35mm] max-w-full truncate text-center leading-none font-bold text-zinc-700"
              :style="{ fontSize: pt(4.1) }"
            >
              {{ copy.frontQrCaption.trim() }}
            </span>
          </div>

          <!-- Curved corner arrow indicating Flip to Back -->
          <svg
            v-if="visibility.flipArrow"
            aria-hidden="true"
            viewBox="0 0 18 14"
            class="h-[2.7mm] w-[3.4mm] shrink-0 text-zinc-900"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 11.5C7 11.5 11.5 9.5 14 4" />
            <path d="M10.2 4.4L14.2 3.4L15 7.4" />
          </svg>
        </div>
      </div>

      <!-- Classic full-width layout WITHOUT Front Website QR -->
      <div
        v-else
        class="flex min-h-0 flex-1 flex-col justify-between px-[2.3mm] pt-[1.1mm] pb-[1.3mm]"
      >
        <div class="space-y-[0.35mm]">
          <div
            v-if="visibility.frontHeadline && (copy.frontHeadline.trim() || visibility.brandIcon)"
            class="flex items-center gap-[1.1mm]"
          >
            <!-- Tiny 4-dot DropNote emblem -->
            <span
              v-if="visibility.brandIcon"
              :class="[
                'inline-grid size-[2.9mm] shrink-0 grid-cols-2 place-items-center rounded-[0.75mm] border p-[0.4mm]',
                colorMode === 'ink-saver'
                  ? 'border-rose-300/80 bg-[#fff7ed]'
                  : 'border-zinc-400 bg-white',
              ]"
              aria-hidden="true"
            >
              <span
                :class="[
                  'size-[0.65mm] rounded-full border',
                  colorMode === 'ink-saver' ? 'border-cyan-600' : 'border-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.65mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-blue-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.65mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-emerald-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.65mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-rose-500' : 'bg-zinc-900',
                ]"
              />
            </span>
            <p
              v-if="copy.frontHeadline.trim()"
              class="font-display truncate leading-tight font-bold text-zinc-950"
              :style="{ fontSize: pt(6.6) }"
            >
              {{ copy.frontHeadline }}
            </p>
          </div>

          <p
            v-if="visibility.hostUrl"
            class="font-display truncate leading-[1.06] font-extrabold tracking-tight text-zinc-950"
            :style="{ fontSize: pt(8.8) }"
          >
            {{ hostLabel }}
          </p>

          <p
            v-if="visibility.venueTag && copy.venueTag.trim()"
            :class="[
              'inline-block max-w-full truncate rounded-[0.7mm] border px-[1.1mm] py-[0.15mm] leading-tight font-semibold',
              colorMode === 'ink-saver'
                ? 'border-rose-200 bg-rose-50/50 text-zinc-800'
                : 'border-zinc-300 bg-zinc-50 text-zinc-800',
            ]"
            :style="{ fontSize: pt(4.8) }"
          >
            {{ copy.venueTag.trim() }}
          </p>
        </div>

        <div class="flex items-end justify-between gap-[1mm]">
          <span
            v-if="visibility.frontSubline && copy.frontSubline.trim()"
            class="line-clamp-4 leading-[1.14] font-semibold text-zinc-700 break-words"
            :style="{ fontSize: pt(7.3) }"
          >
            {{ copy.frontSubline }}
          </span>
          <span v-else class="flex-1" />
          <!-- Curved corner arrow indicating Flip to Back -->
          <svg
            v-if="visibility.flipArrow"
            aria-hidden="true"
            viewBox="0 0 18 14"
            class="h-[3.1mm] w-[3.9mm] shrink-0 text-zinc-900"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <path d="M2 11.5C7 11.5 11.5 9.5 14 4" />
            <path d="M10.2 4.4L14.2 3.4L15 7.4" />
          </svg>
        </div>
      </div>
    </div>
  </div>
</template>
