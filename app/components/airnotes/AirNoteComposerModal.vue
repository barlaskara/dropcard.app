<script setup lang="ts">
import { ref, watch } from "vue";
import type { AirNoteVisibilityDto } from "@dropnote/contracts";
import { Globe, Loader2, LocateFixed, Lock, MapPin, Users, X } from "lucide-vue-next";
import BaseModal from "~/components/BaseModal.vue";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  open: boolean;
  coords: { lat: number; lng: number } | null;
  submitting: boolean;
  locating: boolean;
}>();

const emit = defineEmits<{
  close: [];
  refreshLocation: [];
  submit: [
    payload: {
      body: string;
      placeLabel: string | null;
      lat: number;
      lng: number;
      radiusM: number;
      visibility: AirNoteVisibilityDto;
      expiresInDays: number;
    },
  ];
}>();

const body = ref("");
const placeLabel = ref("");
const visibility = ref<AirNoteVisibilityDto>("public");
const radiusM = ref<number>(100);
const expiresInDays = ref<number>(30);

const RADIUS_PRESETS = [50, 100, 250, 500, 1000];
const EXPIRY_PRESETS = [7, 14, 30, 60, 90];

const VISIBILITY_OPTIONS: Array<{
  value: AirNoteVisibilityDto;
  label: string;
  desc: string;
  icon: typeof Globe;
}> = [
  { value: "public", label: "Public", desc: "Anyone walking inside radius", icon: Globe },
  { value: "friends", label: "Friends", desc: "Only saved DropNote contacts", icon: Users },
  { value: "private", label: "Just me", desc: "Personal geo-memo at this spot", icon: Lock },
];

watch(
  () => props.open,
  (isOpen) => {
    if (isOpen) {
      body.value = "";
      placeLabel.value = "";
      visibility.value = "public";
      radiusM.value = 100;
      expiresInDays.value = 30;
    }
  },
);

function handleSubmit() {
  if (!props.coords || !body.value.trim() || props.submitting) return;
  emit("submit", {
    body: body.value.trim(),
    placeLabel: placeLabel.value.trim() || null,
    lat: props.coords.lat,
    lng: props.coords.lng,
    radiusM: radiusM.value,
    visibility: visibility.value,
    expiresInDays: expiresInDays.value,
  });
}
</script>

<template>
  <BaseModal
    :open="open"
    label="Drop an AirNote here"
    variant="sheet"
    panel-class="max-h-[90dvh] max-w-lg space-y-4 overflow-y-auto p-5 sm:p-6"
    @close="emit('close')"
  >
    <div class="flex items-start justify-between gap-3">
      <div class="space-y-1">
        <h2 class="font-display text-lg font-bold text-foreground">Drop an AirNote</h2>
        <p class="text-xs text-muted-foreground">
          Pinned to your current GPS spot — stays hidden until someone walks inside the radius.
        </p>
      </div>
      <button
        type="button"
        aria-label="Close AirNote composer"
        class="theme-motion grid size-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-secondary hover:text-foreground"
        @click="emit('close')"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <div class="flex items-center justify-between gap-2 rounded-xl border border-border bg-secondary/40 px-3 py-2 text-xs">
      <div class="flex items-center gap-2 text-muted-foreground">
        <MapPin class="size-3.5 text-primary shrink-0" aria-hidden="true" />
        <span v-if="coords" class="font-mono text-[11px] text-foreground tabular-nums">
          {{ coords.lat.toFixed(5) }}, {{ coords.lng.toFixed(5) }}
        </span>
        <span v-else class="text-amber-600 dark:text-amber-400">
          GPS location required to drop an AirNote.
        </span>
      </div>
      <button
        type="button"
        :disabled="locating"
        class="inline-flex min-h-7 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
        @click="emit('refreshLocation')"
      >
        <LocateFixed :class="cn('size-3', locating && 'animate-spin')" aria-hidden="true" />
        <span>{{ locating ? "Locating…" : "Refresh" }}</span>
      </button>
    </div>

    <form class="space-y-4" @submit.prevent="handleSubmit">
      <div class="space-y-1.5">
        <label class="block text-xs font-semibold text-foreground" for="airnote-body">
          Note message <span class="text-muted-foreground">(text only, max 500 chars)</span>
        </label>
        <textarea
          id="airnote-body"
          v-model="body"
          rows="4"
          maxlength="500"
          placeholder="Leave a thought, local tip, or shy hello tied strictly to this spot…"
          class="w-full rounded-xl border border-border bg-background p-3 text-sm outline-none focus-visible:border-ring"
        />
        <p class="text-right font-mono text-[10px] text-muted-foreground tabular-nums">
          {{ body.length }} / 500
        </p>
      </div>

      <div class="space-y-1.5">
        <label class="block text-xs font-semibold text-foreground" for="airnote-label">
          Spot or landmark hint <span class="text-muted-foreground">(optional, shown before unlock)</span>
        </label>
        <input
          id="airnote-label"
          v-model="placeLabel"
          maxlength="80"
          placeholder="e.g. Lindenhof bench, Café Barista window, Quad steps"
          class="min-h-10 w-full rounded-xl border border-border bg-background px-3 text-xs outline-none focus-visible:border-ring"
        />
      </div>

      <div class="space-y-1.5">
        <p class="text-xs font-semibold text-foreground">Who can unlock it?</p>
        <div class="grid grid-cols-3 gap-2">
          <button
            v-for="opt in VISIBILITY_OPTIONS"
            :key="opt.value"
            type="button"
            :class="
              cn(
                'theme-motion flex flex-col items-start gap-1 rounded-xl border p-2.5 text-left',
                visibility === opt.value
                  ? 'border-primary bg-primary/10 text-foreground'
                  : 'border-border bg-secondary/40 text-muted-foreground hover:text-foreground',
              )
            "
            @click="visibility = opt.value"
          >
            <span class="inline-flex items-center gap-1 text-xs font-bold">
              <component :is="opt.icon" class="size-3.5 text-primary" aria-hidden="true" />
              {{ opt.label }}
            </span>
            <span class="text-[10px] leading-tight">{{ opt.desc }}</span>
          </button>
        </div>
      </div>

      <div class="space-y-2">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-foreground">Unlock radius</span>
          <span class="font-mono font-bold text-primary tabular-nums">
            {{ radiusM >= 1000 ? "1.0 km" : `${radiusM} m` }}
          </span>
        </div>
        <input
          v-model.number="radiusM"
          type="range"
          min="25"
          max="1000"
          step="25"
          class="w-full accent-primary"
        />
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="preset in RADIUS_PRESETS"
            :key="preset"
            type="button"
            :class="
              cn(
                'min-h-7 rounded-lg border px-2 text-[11px] font-semibold tabular-nums',
                radiusM === preset
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-secondary/60 text-muted-foreground',
              )
            "
            @click="radiusM = preset"
          >
            {{ preset >= 1000 ? "1 km" : `${preset}m` }}
          </button>
        </div>
      </div>

      <div class="space-y-1.5">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-foreground">Expires after</span>
          <span class="text-[11px] text-muted-foreground">Max 90 days · Renewable</span>
        </div>
        <div class="flex flex-wrap gap-1.5">
          <button
            v-for="d in EXPIRY_PRESETS"
            :key="d"
            type="button"
            :class="
              cn(
                'min-h-8 rounded-lg border px-2.5 text-xs font-semibold tabular-nums',
                expiresInDays === d
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-secondary/60 text-muted-foreground',
              )
            "
            @click="expiresInDays = d"
          >
            {{ d }}d
          </button>
        </div>
      </div>

      <div class="flex gap-2 pt-2">
        <button
          type="submit"
          :disabled="!coords || !body.trim() || submitting"
          class="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
        >
          <Loader2 v-if="submitting" class="size-4 animate-spin" aria-hidden="true" />
          <span>{{ submitting ? "Dropping…" : "Drop AirNote Here" }}</span>
        </button>
        <button
          type="button"
          class="theme-motion min-h-11 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-secondary-foreground"
          @click="emit('close')"
        >
          Cancel
        </button>
      </div>
    </form>
  </BaseModal>
</template>
