<script setup lang="ts">
import { computed } from "vue";
import { Loader2, MapPin, RotateCcw } from "lucide-vue-next";
import type { LocationGateInfo, MatchedCandidate } from "~/components/drawcode/scanTypes";

const props = defineProps<{
  candidate: MatchedCandidate;
  gate: LocationGateInfo;
  verifying: boolean;
  geoError: string | null;
}>();

const emit = defineEmits<{
  verifyLocation: [];
  reset: [];
}>();

const spotName = computed(() => (props.gate.locationLabel ? ` of ${props.gate.locationLabel}` : ""));
const distText = computed(() =>
  props.gate.distanceM != null
    ? props.gate.distanceM >= 1000
      ? `${(props.gate.distanceM / 1000).toFixed(1)} km`
      : `${Math.round(props.gate.distanceM)} m`
    : null,
);
</script>

<template>
  <div class="surface-card space-y-4 border-2 border-amber-500/40 p-6">
    <div class="flex items-center justify-between gap-2 border-b border-border pb-3">
      <span class="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-amber-500 dark:text-amber-400">
        <MapPin class="size-4" aria-hidden="true" />
        <span>
          {{
            candidate.scanSource === "qr"
              ? "Location Lock (Note QR)"
              : `Location Lock (${Math.round(candidate.score * 100)}% Shape Match)`
          }}
        </span>
      </span>
      <span class="font-mono text-[11px] text-muted-foreground tabular-nums">
        Within {{ gate.radiusM >= 1000 ? `${gate.radiusM / 1000} km` : `${gate.radiusM} m` }}
      </span>
    </div>

    <div class="space-y-1.5">
      <h2 class="font-display text-lg font-bold text-foreground">
        {{ candidate.title || "Location-Pinned Note" }}
      </h2>
      <p class="text-xs leading-relaxed text-muted-foreground">
        {{
          gate.reason === "out_of_range" && distText
            ? `You are about ${distText} away. Move within ${gate.radiusM} m${spotName} to reveal its secret note.`
            : `${candidate.scanSource === "qr" ? "Note QR scanned!" : "Drawing matched!"} Verify your GPS location within ${gate.radiusM} m${spotName} to unlock this secret note.`
        }}
      </p>
    </div>

    <div
      v-if="geoError"
      class="rounded-2xl border border-destructive/25 bg-destructive/10 p-3 text-xs text-destructive"
    >
      {{ geoError }}
    </div>

    <div class="space-y-2">
      <button
        type="button"
        :disabled="verifying"
        class="theme-motion flex min-h-12 w-full items-center justify-center gap-2 rounded-2xl bg-primary text-sm font-bold text-primary-foreground shadow-soft disabled:opacity-60"
        @click="emit('verifyLocation')"
      >
        <template v-if="verifying">
          <Loader2 class="size-4 animate-spin" aria-hidden="true" />
          <span>Checking GPS…</span>
        </template>
        <template v-else>
          <MapPin class="size-4" aria-hidden="true" />
          <span>
            {{ gate.reason === "out_of_range" ? "Re-check GPS Location" : "Verify GPS Location" }}
          </span>
        </template>
      </button>

      <button
        type="button"
        class="theme-motion flex min-h-11 w-full items-center justify-center gap-1.5 rounded-xl border border-border bg-secondary text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        @click="emit('reset')"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>{{ candidate.scanSource === "qr" ? "Scan Another QR" : "Scan Another DropCode" }}</span>
      </button>
    </div>
  </div>
</template>
