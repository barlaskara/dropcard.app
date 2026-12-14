<script setup lang="ts">
import { computed } from "vue";
import {
  TEXT_SCALE_FACTORS,
  createDefaultCardVisibility,
  parseStepLines,
  type CardColorMode,
  type CardVisibility,
  type DropCodeCardCopy,
  type TextScale,
} from "./types";

const props = withDefaults(
  defineProps<{
    cardNumber: number;
    hostLabel: string;
    colorMode: CardColorMode;
    copy: DropCodeCardCopy;
    visibility?: CardVisibility;
    textScale?: TextScale;
  }>(),
  {
    visibility: () => createDefaultCardVisibility(),
    textScale: "standard",
  },
);

const BULLET_COLORS = ["#0891b2", "#3b82f6", "#10b981", "#f43f5e"] as const;

const receiverSteps = computed(() => parseStepLines(props.copy.receiverBody));
const senderSteps = computed(() => parseStepLines(props.copy.senderBody));
const scale = computed(() => TEXT_SCALE_FACTORS[props.textScale]);

const showHeaderRow = computed(
  () =>
    props.visibility.brandIcon ||
    props.visibility.hostUrl ||
    props.visibility.cardNumbers,
);

function pt(base: number): string {
  return `${(base * scale.value).toFixed(2)}pt`;
}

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
    <template v-if="visibility.accentBar">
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
    </template>

    <div class="flex min-h-0 flex-1 flex-col justify-between px-[2.3mm] pt-[1.6mm] pb-[1.5mm]">
      <div class="space-y-[1.1mm]">
        <!-- Website & card number header -->
        <div
          v-if="showHeaderRow"
          class="flex items-center justify-between gap-1 border-b border-zinc-200 pb-[0.9mm]"
        >
          <div class="flex min-w-0 items-center gap-[1.1mm]">
            <span
              v-if="visibility.brandIcon"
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
            <span
              v-if="visibility.hostUrl"
              class="font-display truncate leading-none font-extrabold tracking-tight text-zinc-950"
              :style="{ fontSize: pt(8.8) }"
            >
              {{ hostLabel }}
            </span>
          </div>
          <span
            v-if="visibility.cardNumbers"
            class="shrink-0 font-mono font-semibold text-zinc-500"
            :style="{ fontSize: pt(5.0) }"
          >
            #{{ cardNumber }}
          </span>
        </div>

        <!-- Optional Venue / Space tag -->
        <p
          v-if="visibility.venueTag && copy.venueTag.trim()"
          :class="[
            'truncate rounded-[0.8mm] border px-[1.2mm] py-[0.35mm] leading-tight font-semibold',
            colorMode === 'ink-saver'
              ? 'border-sky-200 bg-sky-50/50 text-zinc-800'
              : 'border-zinc-300 bg-zinc-50 text-zinc-800',
          ]"
          :style="{ fontSize: pt(5.1) }"
        >
          {{ copy.venueTag.trim() }}
        </p>

        <!-- Read First Safety & Guide Banner -->
        <p
          v-if="visibility.backNotice && copy.backNotice.trim()"
          :class="[
            'rounded-[0.8mm] border px-[1.2mm] py-[0.45mm] text-center leading-[1.18] font-bold break-words',
            colorMode === 'ink-saver'
              ? 'border-amber-300 bg-amber-50/70 text-zinc-900'
              : 'border-zinc-400 bg-zinc-50 text-zinc-900',
          ]"
          :style="{ fontSize: pt(4.85) }"
        >
          {{ copy.backNotice.trim() }}
        </p>

        <!-- Receiver steps -->
        <div v-if="visibility.receiverSection" class="space-y-[0.4mm]">
          <p
            v-if="copy.receiverHeading.trim()"
            class="font-display leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950"
            :style="{ fontSize: pt(5.5) }"
          >
            {{ copy.receiverHeading }}
          </p>
          <ul class="space-y-[0.35mm]">
            <li
              v-for="(step, idx) in receiverSteps"
              :key="`rec-${idx}`"
              class="flex items-start gap-[1.1mm] leading-[1.2] text-zinc-700"
              :style="{ fontSize: pt(4.95) }"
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
        <div
          v-if="visibility.senderSection"
          :class="[
            'space-y-[0.4mm]',
            visibility.receiverSection ? 'border-t border-zinc-200/80 pt-[0.9mm]' : '',
          ]"
        >
          <p
            v-if="copy.senderHeading.trim()"
            class="font-display leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950"
            :style="{ fontSize: pt(5.5) }"
          >
            {{ copy.senderHeading }}
          </p>
          <ul class="space-y-[0.35mm]">
            <li
              v-for="(step, idx) in senderSteps"
              :key="`send-${idx}`"
              class="flex items-start gap-[1.1mm] leading-[1.2] text-zinc-700"
              :style="{ fontSize: pt(4.95) }"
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
      <div
        v-if="visibility.ageBox || visibility.safetyBox || (visibility.footerNote && copy.footerNote.trim())"
        class="space-y-[1.1mm] pt-[0.6mm]"
      >
        <div v-if="visibility.ageBox || visibility.safetyBox" class="space-y-[0.8mm]">
          <!-- Box 1: Age Requirement -->
          <div
            v-if="visibility.ageBox"
            :class="[
              'rounded-[1.1mm] border px-[1.4mm] py-[0.65mm]',
              colorMode === 'ink-saver'
                ? 'border-sky-300 bg-sky-50/50'
                : 'border-zinc-400 bg-zinc-50',
            ]"
          >
            <p
              v-if="copy.ageHeading.trim()"
              class="font-display leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950"
              :style="{ fontSize: pt(5.0) }"
            >
              {{ copy.ageHeading }}
            </p>
            <p
              v-if="copy.ageBody.trim()"
              class="mt-[0.2mm] leading-[1.18] text-zinc-700 break-words"
              :style="{ fontSize: pt(4.75) }"
            >
              {{ copy.ageBody }}
            </p>
          </div>

          <!-- Box 2: Your Safety First -->
          <div
            v-if="visibility.safetyBox"
            :class="[
              'rounded-[1.1mm] border px-[1.4mm] py-[0.65mm]',
              colorMode === 'ink-saver'
                ? 'border-rose-300 bg-rose-50/50'
                : 'border-zinc-400 bg-zinc-50',
            ]"
          >
            <p
              v-if="copy.safetyHeading.trim()"
              class="font-display leading-tight font-extrabold uppercase tracking-[0.03em] text-zinc-950"
              :style="{ fontSize: pt(5.0) }"
            >
              {{ copy.safetyHeading }}
            </p>
            <p
              v-if="copy.safetyBody.trim()"
              class="mt-[0.2mm] leading-[1.18] text-zinc-700 break-words"
              :style="{ fontSize: pt(4.75) }"
            >
              {{ copy.safetyBody }}
            </p>
          </div>
        </div>

        <p
          v-if="visibility.footerNote && copy.footerNote.trim()"
          class="border-t border-zinc-200 pt-[0.8mm] text-center leading-[1.15] font-bold text-zinc-900 break-words"
          :style="{ fontSize: pt(5.1) }"
        >
          {{ copy.footerNote }}
        </p>
      </div>
    </div>
  </div>
</template>
