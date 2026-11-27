<script setup lang="ts">
import type { CardColorMode, DropCodeCardCopy } from "./types";

withDefaults(
  defineProps<{
    hostLabel: string;
    colorMode: CardColorMode;
    showCenterHint?: boolean;
    copy: DropCodeCardCopy;
  }>(),
  {
    showCenterHint: true,
  },
);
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
        v-if="showCenterHint"
        aria-hidden="true"
        class="pointer-events-none absolute inset-[22.5%] border border-dashed border-zinc-200/80"
      />
    </div>

    <!-- 5.5mm Pure White Quiet Buffer below markers so front text never confuses detection -->
    <div class="h-[5.5mm] w-full shrink-0 bg-white" aria-hidden="true" />

    <!-- Bottom 24.5mm Caption & Flip Cue Zone (outside marker square) -->
    <div class="flex min-h-0 flex-1 flex-col bg-white">
      <!-- Thin pastel accent bar (matches public/icon.svg) or monochrome rule -->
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

      <div class="flex min-h-0 flex-1 flex-col justify-between px-[2.3mm] pt-[1.1mm] pb-[1.3mm]">
        <div class="space-y-[0.35mm]">
          <div class="flex items-center gap-[1.1mm]">
            <!-- Tiny 4-dot DropNote emblem -->
            <span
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
            <p class="font-display truncate text-[6.6pt] leading-tight font-bold text-zinc-950">
              {{ copy.frontHeadline }}
            </p>
          </div>

          <p class="font-display truncate text-[8.8pt] leading-[1.06] font-extrabold tracking-tight text-zinc-950">
            {{ hostLabel }}
          </p>

          <p
            v-if="copy.venueTag.trim()"
            :class="[
              'inline-block max-w-full truncate rounded-[0.7mm] border px-[1.1mm] py-[0.15mm] text-[4.8pt] leading-tight font-semibold',
              colorMode === 'ink-saver'
                ? 'border-rose-200 bg-rose-50/50 text-zinc-800'
                : 'border-zinc-300 bg-zinc-50 text-zinc-800',
            ]"
          >
            {{ copy.venueTag.trim() }}
          </p>
        </div>

        <div class="flex items-end justify-between gap-[1mm]">
          <span class="line-clamp-4 text-[7.3pt] leading-[1.14] font-semibold text-zinc-700">
            {{ copy.frontSubline }}
          </span>
          <!-- Curved corner arrow indicating Flip to Back -->
          <svg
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
