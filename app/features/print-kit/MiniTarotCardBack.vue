<script setup lang="ts">
import type { CardColorMode, DropCodeCardCopy } from "./types";

defineProps<{
  cardNumber: number;
  hostLabel: string;
  colorMode: CardColorMode;
  copy: DropCodeCardCopy;
}>();
</script>

<template>
  <div
    data-card-size="45x75mm"
    class="box-border flex h-[75mm] w-[45mm] shrink-0 flex-col overflow-hidden bg-white text-zinc-950 select-none"
  >
    <!-- Top thin pastel bar (ink-saver logo palette) or monochrome rule -->
    <div
      v-if="colorMode === 'ink-saver'"
      aria-hidden="true"
      class="grid h-[1.1mm] w-full shrink-0 grid-cols-4"
    >
      <span class="bg-[#67e8f9]" />
      <span class="bg-[#93c5fd]" />
      <span class="bg-[#6ee7b7]" />
      <span class="bg-[#fda4af]" />
    </div>
    <div v-else aria-hidden="true" class="h-[0.7mm] w-full shrink-0 bg-zinc-900" />

    <div class="flex min-h-0 flex-1 flex-col justify-between px-[2.5mm] pt-[2mm] pb-[1.9mm]">
      <div class="space-y-[1.6mm]">
        <!-- Large prominent website header -->
        <div class="flex items-center justify-between gap-1 border-b border-zinc-200 pb-[1.2mm]">
          <div class="flex min-w-0 items-center gap-[1.3mm]">
            <span
              :class="[
                'inline-grid size-[3.8mm] shrink-0 grid-cols-2 place-items-center rounded-[0.9mm] border p-[0.55mm]',
                colorMode === 'ink-saver'
                  ? 'border-rose-300/80 bg-[#fff7ed]'
                  : 'border-zinc-500 bg-white',
              ]"
              aria-hidden="true"
            >
              <span
                :class="[
                  'size-[0.85mm] rounded-full border',
                  colorMode === 'ink-saver' ? 'border-cyan-600' : 'border-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.85mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-blue-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.85mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-emerald-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.85mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-rose-500' : 'bg-zinc-900',
                ]"
              />
            </span>
            <span class="font-display truncate text-[9.6pt] leading-none font-extrabold tracking-tight text-zinc-950">
              {{ hostLabel }}
            </span>
          </div>
          <span class="shrink-0 font-mono text-[5.5pt] font-semibold text-zinc-500">
            #{{ cardNumber }}
          </span>
        </div>

        <!-- Optional Venue / Space tag -->
        <p
          v-if="copy.venueTag.trim()"
          :class="[
            'truncate rounded-[1mm] border px-[1.4mm] py-[0.5mm] text-[5.7pt] leading-tight font-semibold',
            colorMode === 'ink-saver'
              ? 'border-sky-200 bg-sky-50/50 text-zinc-800'
              : 'border-zinc-300 bg-zinc-50 text-zinc-800',
          ]"
        >
          {{ copy.venueTag.trim() }}
        </p>

        <!-- Receiver block -->
        <div class="space-y-[0.4mm]">
          <p class="font-display text-[5.9pt] leading-tight font-extrabold uppercase tracking-[0.04em] text-zinc-950">
            {{ copy.receiverHeading }}
          </p>
          <p class="text-[5.45pt] leading-[1.28] text-zinc-700 break-words">
            {{ copy.receiverBody }}
          </p>
        </div>

        <!-- Sender / Dropper block -->
        <div class="space-y-[0.4mm] border-t border-zinc-200/80 pt-[1mm]">
          <p class="font-display text-[5.9pt] leading-tight font-extrabold uppercase tracking-[0.04em] text-zinc-950">
            {{ copy.senderHeading }}
          </p>
          <p class="text-[5.45pt] leading-[1.28] text-zinc-700 break-words">
            {{ copy.senderBody }}
          </p>
        </div>
      </div>

      <!-- Calm Age & Choice Safety Box & Footer -->
      <div class="space-y-[0.9mm] pt-[0.8mm]">
        <div
          :class="[
            'rounded-[1.3mm] border px-[1.5mm] py-[1mm]',
            colorMode === 'ink-saver'
              ? 'border-rose-300 bg-rose-50/45'
              : 'border-zinc-400 bg-zinc-50',
          ]"
        >
          <p class="font-display text-[5.5pt] leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950">
            {{ copy.safetyHeading }}
          </p>
          <p class="mt-[0.3mm] text-[5.15pt] leading-[1.24] text-zinc-700 break-words">
            {{ copy.safetyBody }}
          </p>
        </div>

        <p class="border-t border-zinc-200 pt-[0.6mm] text-center font-mono text-[5pt] leading-tight text-zinc-500 truncate">
          {{ copy.footerNote }}
        </p>
      </div>
    </div>
  </div>
</template>
