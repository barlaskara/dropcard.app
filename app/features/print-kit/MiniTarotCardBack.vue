<script setup lang="ts">
import { computed } from "vue";
import { parseStepLines, type CardColorMode, type DropCodeCardCopy } from "./types";

const props = defineProps<{
  cardNumber: number;
  hostLabel: string;
  colorMode: CardColorMode;
  copy: DropCodeCardCopy;
}>();

const BULLET_COLORS = ["#0891b2", "#3b82f6", "#10b981", "#f43f5e"] as const;

const receiverSteps = computed(() => parseStepLines(props.copy.receiverBody));
const senderSteps = computed(() => parseStepLines(props.copy.senderBody));

function bulletColor(idx: number): string {
  if (props.colorMode === "monochrome") return "#18181b";
  return BULLET_COLORS[idx % BULLET_COLORS.length]!;
}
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
      class="grid h-[1mm] w-full shrink-0 grid-cols-4"
    >
      <span class="bg-[#67e8f9]" />
      <span class="bg-[#93c5fd]" />
      <span class="bg-[#6ee7b7]" />
      <span class="bg-[#fda4af]" />
    </div>
    <div v-else aria-hidden="true" class="h-[0.65mm] w-full shrink-0 bg-zinc-900" />

    <div class="flex min-h-0 flex-1 flex-col justify-between px-[2.3mm] pt-[1.6mm] pb-[1.5mm]">
      <div class="space-y-[1.15mm]">
        <!-- Large prominent website header -->
        <div class="flex items-center justify-between gap-1 border-b border-zinc-200 pb-[0.9mm]">
          <div class="flex min-w-0 items-center gap-[1.1mm]">
            <span
              :class="[
                'inline-grid size-[3.4mm] shrink-0 grid-cols-2 place-items-center rounded-[0.8mm] border p-[0.45mm]',
                colorMode === 'ink-saver'
                  ? 'border-rose-300/80 bg-[#fff7ed]'
                  : 'border-zinc-500 bg-white',
              ]"
              aria-hidden="true"
            >
              <span
                :class="[
                  'size-[0.75mm] rounded-full border',
                  colorMode === 'ink-saver' ? 'border-cyan-600' : 'border-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.75mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-blue-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.75mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-emerald-500' : 'bg-zinc-900',
                ]"
              />
              <span
                :class="[
                  'size-[0.75mm] rounded-full',
                  colorMode === 'ink-saver' ? 'bg-rose-500' : 'bg-zinc-900',
                ]"
              />
            </span>
            <span class="font-display truncate text-[8.8pt] leading-none font-extrabold tracking-tight text-zinc-950">
              {{ hostLabel }}
            </span>
          </div>
          <span class="shrink-0 font-mono text-[5pt] font-semibold text-zinc-500">
            #{{ cardNumber }}
          </span>
        </div>

        <!-- Optional Venue / Space tag -->
        <p
          v-if="copy.venueTag.trim()"
          :class="[
            'truncate rounded-[0.8mm] border px-[1.2mm] py-[0.35mm] text-[5.1pt] leading-tight font-semibold',
            colorMode === 'ink-saver'
              ? 'border-sky-200 bg-sky-50/50 text-zinc-800'
              : 'border-zinc-300 bg-zinc-50 text-zinc-800',
          ]"
        >
          {{ copy.venueTag.trim() }}
        </p>

        <!-- Read First Safety & Guide Banner -->
        <p
          v-if="copy.backNotice.trim()"
          :class="[
            'rounded-[0.8mm] border px-[1.2mm] py-[0.45mm] text-center text-[4.85pt] leading-[1.18] font-bold break-words',
            colorMode === 'ink-saver'
              ? 'border-amber-300 bg-amber-50/70 text-zinc-900'
              : 'border-zinc-400 bg-zinc-50 text-zinc-900',
          ]"
        >
          {{ copy.backNotice.trim() }}
        </p>

        <!-- Receiver steps -->
        <div class="space-y-[0.4mm]">
          <p class="font-display text-[5.5pt] leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950">
            {{ copy.receiverHeading }}
          </p>
          <ul class="space-y-[0.35mm]">
            <li
              v-for="(step, idx) in receiverSteps"
              :key="`rec-${idx}`"
              class="flex items-start gap-[1.1mm] text-[4.95pt] leading-[1.2] text-zinc-700"
            >
              <span
                aria-hidden="true"
                class="mt-[0.75mm] size-[1.15mm] shrink-0 rounded-full"
                :style="{ backgroundColor: bulletColor(idx) }"
              />
              <span class="min-w-0 break-words">{{ step }}</span>
            </li>
          </ul>
        </div>

        <!-- Sender / Dropper steps -->
        <div class="space-y-[0.4mm] border-t border-zinc-200/80 pt-[0.9mm]">
          <p class="font-display text-[5.5pt] leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950">
            {{ copy.senderHeading }}
          </p>
          <ul class="space-y-[0.35mm]">
            <li
              v-for="(step, idx) in senderSteps"
              :key="`send-${idx}`"
              class="flex items-start gap-[1.1mm] text-[4.95pt] leading-[1.2] text-zinc-700"
            >
              <span
                aria-hidden="true"
                class="mt-[0.75mm] size-[1.15mm] shrink-0 rounded-full"
                :style="{ backgroundColor: bulletColor(idx + 1) }"
              />
              <span class="min-w-0 break-words">{{ step }}</span>
            </li>
          </ul>
        </div>
      </div>

      <!-- Two Separate Safety Boxes (lifted above footer link) & Fully Visible About Link -->
      <div class="space-y-[1.1mm] pt-[0.6mm]">
        <div class="space-y-[0.8mm]">
          <!-- Box 1: Age Requirement -->
          <div
            :class="[
              'rounded-[1.1mm] border px-[1.4mm] py-[0.65mm]',
              colorMode === 'ink-saver'
                ? 'border-sky-300 bg-sky-50/50'
                : 'border-zinc-400 bg-zinc-50',
            ]"
          >
            <p class="font-display text-[5pt] leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950">
              {{ copy.ageHeading }}
            </p>
            <p class="mt-[0.2mm] text-[4.75pt] leading-[1.18] text-zinc-700 break-words">
              {{ copy.ageBody }}
            </p>
          </div>

          <!-- Box 2: Your Safety First -->
          <div
            :class="[
              'rounded-[1.1mm] border px-[1.4mm] py-[0.65mm]',
              colorMode === 'ink-saver'
                ? 'border-rose-300 bg-rose-50/50'
                : 'border-zinc-400 bg-zinc-50',
            ]"
          >
            <p class="font-display text-[5pt] leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950">
              {{ copy.safetyHeading }}
            </p>
            <p class="mt-[0.2mm] text-[4.75pt] leading-[1.18] text-zinc-700 break-words">
              {{ copy.safetyBody }}
            </p>
          </div>
        </div>

        <p class="border-t border-zinc-200 pt-[0.8mm] text-center text-[5.1pt] leading-[1.15] font-bold text-zinc-900 break-words">
          {{ copy.footerNote }}
        </p>
      </div>
    </div>
  </div>
</template>
