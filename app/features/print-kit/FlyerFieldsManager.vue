<script setup lang="ts">
import { Eye, EyeOff, RotateCcw } from "lucide-vue-next";
import type { FlyerCopy, FlyerVisibility, PrintLocale } from "./types";

const copy = defineModel<FlyerCopy>("copy", { required: true });
const visibility = defineModel<FlyerVisibility>("visibility", { required: true });

defineProps<{
  locale: PrintLocale;
}>();

defineEmits<{
  reset: [];
}>();

function counterClass(length: number, max: number): string {
  return length >= Math.floor(max * 0.85)
    ? "text-amber-600 dark:text-amber-400"
    : "text-muted-foreground";
}
</script>

<template>
  <div class="space-y-3 rounded-xl border border-border bg-secondary/40 p-3.5 sm:p-4">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div>
        <p class="text-xs font-bold text-foreground">
          Manage Flyer Text &amp; Section Visibility ({{ locale.toUpperCase() }})
        </p>
        <p class="text-[11px] text-muted-foreground">
          Customize every flyer label, QR caption, step, and footer line. Updates preview &amp; PDF live.
        </p>
      </div>
      <button
        type="button"
        class="inline-flex items-center gap-1 rounded-lg border border-border bg-background px-2.5 py-1 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
        @click="$emit('reset')"
      >
        <RotateCcw class="size-3" aria-hidden="true" />
        <span>Reset flyer defaults</span>
      </button>
    </div>

    <div class="space-y-3">
      <!-- Intro Description -->
      <div :class="{ 'opacity-55': !visibility.subline }">
        <div class="mb-1 flex items-center justify-between gap-2">
          <label for="fl-subline" class="text-[11px] font-semibold text-foreground">
            Intro Description
          </label>
          <div class="flex items-center gap-2">
            <span class="font-mono text-[10px]" :class="counterClass(copy.subline.length, 240)">
              {{ copy.subline.length }}/240
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
              @click="visibility.subline = !visibility.subline"
            >
              <Eye v-if="visibility.subline" class="size-3 text-primary" aria-hidden="true" />
              <EyeOff v-else class="size-3" aria-hidden="true" />
              <span>{{ visibility.subline ? "Shown" : "Hidden" }}</span>
            </button>
          </div>
        </div>
        <textarea
          id="fl-subline"
          v-model="copy.subline"
          :disabled="!visibility.subline"
          rows="2"
          maxlength="240"
          class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
        />
      </div>

      <!-- QR Caption & How It Works Label -->
      <div class="grid grid-cols-1 gap-3 sm:grid-cols-2">
        <div :class="{ 'opacity-55': !visibility.qr || !visibility.qrCaption }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="fl-qr-cap" class="text-[11px] font-semibold text-foreground">
              QR Box Caption
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.qrCaption.length, 32)">
                {{ copy.qrCaption.length }}/32
              </span>
              <button
                type="button"
                :disabled="!visibility.qr"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground disabled:opacity-50"
                @click="visibility.qrCaption = !visibility.qrCaption"
              >
                <Eye v-if="visibility.qrCaption" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.qrCaption ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="fl-qr-cap"
            v-model="copy.qrCaption"
            :disabled="!visibility.qr || !visibility.qrCaption"
            type="text"
            maxlength="32"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>

        <div :class="{ 'opacity-55': !visibility.howItWorksLabel }">
          <div class="mb-1 flex items-center justify-between gap-2">
            <label for="fl-how-label" class="text-[11px] font-semibold text-foreground">
              Section Eyebrow Label
            </label>
            <div class="flex items-center gap-2">
              <span class="font-mono text-[10px]" :class="counterClass(copy.howItWorksLabel.length, 75)">
                {{ copy.howItWorksLabel.length }}/75
              </span>
              <button
                type="button"
                class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
                @click="visibility.howItWorksLabel = !visibility.howItWorksLabel"
              >
                <Eye v-if="visibility.howItWorksLabel" class="size-3 text-primary" aria-hidden="true" />
                <EyeOff v-else class="size-3" aria-hidden="true" />
                <span>{{ visibility.howItWorksLabel ? "Shown" : "Hidden" }}</span>
              </button>
            </div>
          </div>
          <input
            id="fl-how-label"
            v-model="copy.howItWorksLabel"
            :disabled="!visibility.howItWorksLabel"
            type="text"
            maxlength="75"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
          />
        </div>
      </div>

      <!-- 3-Step Boxes -->
      <div class="space-y-2" :class="{ 'opacity-55': !visibility.steps }">
        <div class="flex items-center justify-between gap-2">
          <span class="text-[11px] font-semibold text-foreground">3-Step Guide Boxes</span>
          <button
            type="button"
            class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
            @click="visibility.steps = !visibility.steps"
          >
            <Eye v-if="visibility.steps" class="size-3 text-primary" aria-hidden="true" />
            <EyeOff v-else class="size-3" aria-hidden="true" />
            <span>{{ visibility.steps ? "Shown" : "Hidden" }}</span>
          </button>
        </div>

        <div class="grid grid-cols-1 gap-3 sm:grid-cols-3">
          <div>
            <label for="fl-s1t" class="mb-1 block text-[11px] font-semibold text-foreground">
              Step 1 Title
            </label>
            <input
              id="fl-s1t"
              v-model="copy.step1Title"
              :disabled="!visibility.steps"
              type="text"
              maxlength="36"
              class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
            <textarea
              v-model="copy.step1Body"
              :disabled="!visibility.steps"
              aria-label="Step 1 description"
              rows="3"
              maxlength="180"
              class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label for="fl-s2t" class="mb-1 block text-[11px] font-semibold text-foreground">
              Step 2 Title
            </label>
            <input
              id="fl-s2t"
              v-model="copy.step2Title"
              :disabled="!visibility.steps"
              type="text"
              maxlength="36"
              class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
            <textarea
              v-model="copy.step2Body"
              :disabled="!visibility.steps"
              aria-label="Step 2 description"
              rows="3"
              maxlength="180"
              class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
          </div>

          <div>
            <label for="fl-s3t" class="mb-1 block text-[11px] font-semibold text-foreground">
              Step 3 Title
            </label>
            <input
              id="fl-s3t"
              v-model="copy.step3Title"
              :disabled="!visibility.steps"
              type="text"
              maxlength="36"
              class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
            <textarea
              v-model="copy.step3Body"
              :disabled="!visibility.steps"
              aria-label="Step 3 description"
              rows="3"
              maxlength="180"
              class="mt-1.5 w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
            />
          </div>
        </div>
      </div>

      <!-- Safety Line -->
      <div :class="{ 'opacity-55': !visibility.safetyLine }">
        <div class="mb-1 flex items-center justify-between gap-2">
          <label for="fl-safety" class="text-[11px] font-semibold text-foreground">
            Age &amp; Safety Notice
          </label>
          <div class="flex items-center gap-2">
            <span class="font-mono text-[10px]" :class="counterClass(copy.safetyLine.length, 240)">
              {{ copy.safetyLine.length }}/240
            </span>
            <button
              type="button"
              class="inline-flex items-center gap-0.5 text-[10px] font-semibold text-muted-foreground hover:text-foreground"
              @click="visibility.safetyLine = !visibility.safetyLine"
            >
              <Eye v-if="visibility.safetyLine" class="size-3 text-primary" aria-hidden="true" />
              <EyeOff v-else class="size-3" aria-hidden="true" />
              <span>{{ visibility.safetyLine ? "Shown" : "Hidden" }}</span>
            </button>
          </div>
        </div>
        <textarea
          id="fl-safety"
          v-model="copy.safetyLine"
          :disabled="!visibility.safetyLine"
          rows="2"
          maxlength="240"
          class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring disabled:cursor-not-allowed"
        />
      </div>

      <!-- Starter Card Header & Fallback Footer -->
      <div class="grid grid-cols-1 gap-3 border-t border-border/70 pt-2.5 sm:grid-cols-2">
        <div v-if="visibility.starterCard">
          <label for="fl-starter-lbl" class="mb-1 block text-[11px] font-semibold text-foreground">
            Starter Card Cut-Out Label
          </label>
          <input
            id="fl-starter-lbl"
            v-model="copy.starterCardLabel"
            type="text"
            maxlength="70"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
          />
        </div>
        <div v-if="visibility.starterCard">
          <label for="fl-starter-hint" class="mb-1 block text-[11px] font-semibold text-foreground">
            Starter Card Fold Hint
          </label>
          <input
            id="fl-starter-hint"
            v-model="copy.starterCardHint"
            type="text"
            maxlength="70"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
          />
        </div>
        <div v-if="!visibility.starterCard" class="sm:col-span-2">
          <label for="fl-footer-tag" class="mb-1 block text-[11px] font-semibold text-foreground">
            Bottom Flyer Tagline (when starter card is hidden)
          </label>
          <input
            id="fl-footer-tag"
            v-model="copy.footerTagline"
            type="text"
            maxlength="90"
            class="w-full rounded-lg border border-border bg-background px-2.5 py-1.5 text-xs outline-none focus:border-ring"
          />
        </div>
      </div>
    </div>
  </div>
</template>
