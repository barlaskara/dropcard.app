<script setup lang="ts">
import { computed } from "vue";
import { AlertTriangle, ArrowRight, CheckCircle2, X } from "lucide-vue-next";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import { CONFIG } from "@dropnote/vision-core";

const props = defineProps<{
  scannedVariants: Uint8Array[];
  averagedBitmap: Uint8Array | null;
  consensusScorePct: number | null;
  consistencyError: string | null;
  complexityError: string | null;
  duplicateError: string | null;
  error: string | null;
  isConsensusReady: boolean;
}>();

const emit = defineEmits<{
  removeVariant: [index: number];
  approveConsensus: [];
}>();

const scanCount = computed(() => props.scannedVariants.length);
</script>

<template>
  <div class="space-y-3">
    <div v-if="scanCount > 0" class="surface-card space-y-2.5 p-4">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-foreground">
          Captured Detections ({{ scanCount }} of {{ CONFIG.REGISTRATION_SCANS_MIN }}–{{
            CONFIG.REGISTRATION_SCANS_MAX
          }})
        </span>
        <span
          v-if="consensusScorePct !== null"
          :class="[
            'font-mono text-[11px] font-bold tabular-nums',
            consensusScorePct >= CONFIG.CONSISTENCY_THRESHOLD * 100
              ? 'text-emerald-500 dark:text-emerald-400'
              : 'text-amber-500 dark:text-amber-400',
          ]"
        >
          {{ consensusScorePct }}% agreement
        </span>
      </div>

      <div class="flex items-center gap-2.5 overflow-x-auto py-1">
        <div
          v-for="(variant, idx) in scannedVariants"
          :key="idx"
          class="relative flex shrink-0 flex-col items-center gap-1"
        >
          <div class="size-12 overflow-hidden rounded-xl border border-border bg-zinc-900 p-0.5">
            <BitmapCanvas
              :bitmap="variant"
              :grid-size="64"
              pixel-color="#f5f1ea"
              bg-color="#171615"
              :show-border="false"
              fluid
              class="h-full w-full"
            />
          </div>
          <button
            type="button"
            class="absolute -top-1 -right-1 flex size-4 items-center justify-center rounded-full border border-border bg-card text-muted-foreground hover:text-foreground"
            :title="`Remove Scan #${idx + 1}`"
            :aria-label="`Remove Scan #${idx + 1}`"
            @click="emit('removeVariant', idx)"
          >
            <X class="size-2.5" aria-hidden="true" />
          </button>
          <span class="font-mono text-[10px] text-muted-foreground">#{{ idx + 1 }}</span>
        </div>

        <div
          v-if="averagedBitmap"
          class="flex shrink-0 flex-col items-center gap-1 border-l border-border pl-2.5"
        >
          <div class="size-12 overflow-hidden rounded-xl border-2 border-emerald-500 bg-zinc-900 p-0.5">
            <BitmapCanvas
              :bitmap="averagedBitmap"
              :grid-size="64"
              pixel-color="#10b981"
              bg-color="#171615"
              :show-border="false"
              fluid
              class="h-full w-full"
            />
          </div>
          <span class="font-mono text-[10px] font-bold text-emerald-500 dark:text-emerald-400">
            Consensus
          </span>
        </div>
      </div>
    </div>

    <div
      v-if="consistencyError"
      class="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
    >
      <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{{ consistencyError }}</span>
    </div>

    <div
      v-if="complexityError"
      class="flex items-start gap-2 rounded-2xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-600 dark:text-amber-300"
    >
      <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{{ complexityError }}</span>
    </div>

    <div
      v-if="duplicateError"
      class="flex items-start gap-2 rounded-2xl border border-destructive/30 bg-destructive/10 p-3 text-xs text-destructive"
    >
      <AlertTriangle class="mt-0.5 size-4 shrink-0" aria-hidden="true" />
      <span>{{ duplicateError }}</span>
    </div>

    <div
      v-if="error"
      class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
    >
      {{ error }}
    </div>

    <button
      v-if="isConsensusReady"
      type="button"
      class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-emerald-500 font-bold text-sm text-zinc-950 shadow-soft hover:bg-emerald-400"
      @click="emit('approveConsensus')"
    >
      <CheckCircle2 class="size-4" aria-hidden="true" />
      <span>Approve Consensus ({{ scanCount }} scans)</span>
      <ArrowRight class="size-4" aria-hidden="true" />
    </button>
  </div>
</template>
