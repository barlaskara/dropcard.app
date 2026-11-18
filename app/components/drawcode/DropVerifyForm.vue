<script setup lang="ts">
import { ArrowRight, CheckCircle2, Plus, RotateCcw } from "lucide-vue-next";
import BitmapCanvas from "~/components/drawcode/BitmapCanvas.vue";
import LocationLockCard from "~/components/matchbox/LocationLockCard.vue";
import type { GeoCoords, GeoSource, GeoStatus } from "~/composables/useGeolocation";
import { CONFIG } from "~~/shared/drawcode";

defineProps<{
  scanCount: number;
  averagedBitmap: Uint8Array | null;
  scannedVariants: Uint8Array[];
  consensusScorePct: number | null;
  inkRatioPct: number;
  message: string;
  claimLimit: number;
  pinLocation: boolean;
  radiusM: number;
  locationLabel: string;
  geoStatus: GeoStatus;
  geoCoords: GeoCoords | null;
  geoSource: GeoSource;
  geoError: string | null;
  busy: boolean;
  error: string | null;
}>();

const emit = defineEmits<{
  "update:message": [value: string];
  "update:claimLimit": [limit: number];
  togglePinLocation: [];
  "update:radiusM": [radius: number];
  "update:locationLabel": [label: string];
  refreshGeo: [];
  selectOsmLocation: [coords: GeoCoords, label: string];
  addScan: [];
  retake: [];
  submit: [];
}>();
</script>

<template>
  <div class="surface-card space-y-4 p-5">
    <div class="flex items-center justify-between border-b border-border pb-3">
      <span class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-500 dark:text-emerald-400">
        <CheckCircle2 class="size-4" aria-hidden="true" />
        <span>Consensus Verified ({{ scanCount }} Scans)</span>
      </span>
      <div class="flex items-center gap-3">
        <button
          v-if="scanCount < CONFIG.REGISTRATION_SCANS_MAX"
          type="button"
          class="flex items-center gap-1 text-xs font-semibold text-primary hover:opacity-80"
          @click="emit('addScan')"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          <span>Add Scan ({{ scanCount }}/{{ CONFIG.REGISTRATION_SCANS_MAX }})</span>
        </button>
        <button
          type="button"
          class="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-foreground"
          @click="emit('retake')"
        >
          <RotateCcw class="size-3" aria-hidden="true" />
          <span>Retake</span>
        </button>
      </div>
    </div>

    <div class="space-y-3 rounded-2xl border border-border bg-secondary/70 p-3.5">
      <div class="flex items-center gap-4">
        <div
          v-if="averagedBitmap"
          class="size-16 shrink-0 overflow-hidden rounded-xl border border-emerald-500/40 bg-zinc-900 p-1"
        >
          <BitmapCanvas
            :bitmap="averagedBitmap"
            :grid-size="64"
            pixel-color="#10b981"
            bg-color="#171615"
            :show-border="false"
            class-name="h-full w-full"
          />
        </div>
        <div class="space-y-0.5 text-xs">
          <p class="font-bold text-foreground">Ready for hand-off</p>
          <p class="text-[11px] text-muted-foreground tabular-nums">
            {{ consensusScorePct !== null ? `${consensusScorePct}% consensus · ` : "" }}
            {{ scanCount }} scans · {{ inkRatioPct }}% ink
          </p>
        </div>
      </div>

      <div
        v-if="scannedVariants.length > 0"
        class="flex items-center gap-2 overflow-x-auto border-t border-border pt-2"
      >
        <div
          v-for="(v, i) in scannedVariants"
          :key="i"
          class="flex shrink-0 flex-col items-center gap-0.5"
        >
          <div class="size-9 overflow-hidden rounded-lg border border-border bg-zinc-900 p-0.5">
            <BitmapCanvas
              :bitmap="v"
              :grid-size="64"
              pixel-color="#e5e0d5"
              bg-color="#171615"
              :show-border="false"
              class-name="h-full w-full"
            />
          </div>
          <span class="font-mono text-[9px] text-muted-foreground">#{{ i + 1 }}</span>
        </div>
      </div>
    </div>

    <div class="space-y-1.5">
      <label for="spark-message" class="block text-xs font-bold text-foreground">
        Secret Note
      </label>
      <textarea
        id="spark-message"
        rows="3"
        maxlength="200"
        :value="message"
        placeholder="Write something short for whoever scans this slip…"
        class="w-full resize-none rounded-2xl border border-border bg-background p-3 text-sm text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
        @input="emit('update:message', ($event.target as HTMLTextAreaElement).value)"
      />
      <div class="flex justify-between text-[11px] text-muted-foreground tabular-nums">
        <span>Auto-burns after 48h</span>
        <span>{{ message.length }}/200</span>
      </div>
    </div>

    <div class="space-y-1.5">
      <span class="block text-xs font-semibold text-muted-foreground">
        Who can claim this note
      </span>
      <div class="flex gap-2">
        <button
          v-for="lim in [1, 3, 10]"
          :key="lim"
          type="button"
          :class="[
            'theme-motion min-h-10 flex-1 rounded-xl border text-xs font-bold',
            claimLimit === lim
              ? 'border-primary bg-primary text-primary-foreground shadow-soft'
              : 'border-border bg-secondary text-secondary-foreground hover:bg-secondary/80',
          ]"
          @click="emit('update:claimLimit', lim)"
        >
          {{ lim === 1 ? "1 person" : `${lim} people` }}
        </button>
      </div>
    </div>

    <LocationLockCard
      :pin-location="pinLocation"
      :radius-m="radiusM"
      :location-label="locationLabel"
      :geo-status="geoStatus"
      :geo-coords="geoCoords"
      :geo-source="geoSource"
      :geo-error="geoError"
      description="Require scanners to be physically nearby to unlock this slip."
      @toggle-pin-location="emit('togglePinLocation')"
      @update:radius-m="emit('update:radiusM', $event)"
      @update:location-label="emit('update:locationLabel', $event)"
      @request-gps="emit('refreshGeo')"
      @select-osm-location="(c, l) => emit('selectOsmLocation', c, l)"
    />

    <div
      v-if="error"
      class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
    >
      {{ error }}
    </div>

    <button
      type="button"
      :disabled="busy || !message.trim() || (pinLocation && !geoCoords)"
      class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-lift disabled:opacity-50 active:scale-[0.98]"
      @click="emit('submit')"
    >
      <span>{{ busy ? "Dropping…" : "Drop Spark" }}</span>
      <ArrowRight class="size-4" aria-hidden="true" />
    </button>
  </div>
</template>
