<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import type { LocationSuggestion } from "@dropnote/contracts";
import {
  Check,
  LocateFixed,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  ShieldCheck,
  X,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import { reverseGeocodeLabel, useUserLocation } from "~/features/location/useUserLocation";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  GENDER_LABELS,
  MAX_RADAR_RADIUS_KM,
  roundCoarseCoord,
  type GenderOption,
  type RadarFilters,
  type RadarLocation,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const props = defineProps<{
  open: boolean;
  hasOpenActive: boolean;
  location: RadarLocation | null;
  radiusKm: number;
  filters: RadarFilters;
}>();

const emit = defineEmits<{
  close: [];
  apply: [
    payload: {
      location: RadarLocation | null;
      radiusKm: number;
      filters: RadarFilters;
    },
  ];
}>();

const RADIUS_PRESETS = [5, 15, 25, 50] as const;
const GENDER_LIST: GenderOption[] = ["woman", "man", "nonbinary", "other"];

const {
  status: geoStatus,
  error: geoError,
  detectGps,
  searchPlaces,
} = useUserLocation();

const draftLocation = ref<RadarLocation | null>(props.location);
const draftRadius = ref<number>(props.radiusKm || DEFAULT_RADAR_RADIUS_KM);
const draftGenders = ref<GenderOption[]>([...(props.filters?.genders ?? [])]);
const draftMinAge = ref<number>(props.filters?.minAge ?? DEFAULT_MIN_AGE);
const draftMaxAge = ref<number>(props.filters?.maxAge ?? DEFAULT_MAX_AGE);

const placeQuery = ref("");
const placeSuggestions = ref<LocationSuggestion[]>([]);
const searchingPlaces = ref(false);
let placeTimer: ReturnType<typeof setTimeout> | null = null;
let placeSeq = 0;

onUnmounted(() => {
  if (placeTimer) clearTimeout(placeTimer);
});

watch(placeQuery, (q) => {
  if (placeTimer) clearTimeout(placeTimer);
  const trimmed = q.trim();
  if (trimmed.length < 2) {
    placeSuggestions.value = [];
    searchingPlaces.value = false;
    return;
  }
  const seq = ++placeSeq;
  searchingPlaces.value = true;
  placeTimer = setTimeout(() => {
    void (async () => {
      try {
        const res = await searchPlaces(trimmed);
        if (seq !== placeSeq) return;
        placeSuggestions.value = res;
      } catch {
        if (seq !== placeSeq) return;
        placeSuggestions.value = [];
      } finally {
        if (seq === placeSeq) searchingPlaces.value = false;
      }
    })();
  }, 280);
});

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    draftLocation.value = props.location ? { ...props.location } : null;
    draftRadius.value = props.radiusKm || DEFAULT_RADAR_RADIUS_KM;
    draftGenders.value = [...(props.filters?.genders ?? [])];
    draftMinAge.value = props.filters?.minAge ?? DEFAULT_MIN_AGE;
    draftMaxAge.value = props.filters?.maxAge ?? DEFAULT_MAX_AGE;
    placeQuery.value = "";
    placeSuggestions.value = [];
  },
);

async function handleDetectGps() {
  const detected = await detectGps({ forceFresh: true });
  if (!detected) {
    if (geoError.value) toast.error(geoError.value);
    return;
  }
  // Truncate immediately to 2 decimal places (~1.1 km grid) to protect exact address
  const coarseLat = roundCoarseCoord(detected.lat);
  const coarseLng = roundCoarseCoord(detected.lng);

  const label = detected.label || (await reverseGeocodeLabel(coarseLat, coarseLng)) || "Current area";
  draftLocation.value = {
    lat: coarseLat,
    lng: coarseLng,
    label,
    detectedAt: Date.now(),
  };
  toast.success(`Location detected · ${label} (~1.1 km grid)`);
}

function handleSelectPlaceSuggestion(item: LocationSuggestion) {
  const coarseLat = roundCoarseCoord(item.lat);
  const coarseLng = roundCoarseCoord(item.lng);
  const label = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]!.trim()}`
    : item.label;
  draftLocation.value = {
    lat: coarseLat,
    lng: coarseLng,
    label: label.slice(0, 60),
    detectedAt: Date.now(),
  };
  placeQuery.value = "";
  placeSuggestions.value = [];
  toast.success(`Area set to ${draftLocation.value.label} (~1.1 km grid)`);
}

function toggleGender(g: GenderOption) {
  if (draftGenders.value.includes(g)) {
    draftGenders.value = draftGenders.value.filter((x) => x !== g);
  } else {
    draftGenders.value = [...draftGenders.value, g];
  }
}

function handleReset() {
  draftRadius.value = DEFAULT_RADAR_RADIUS_KM;
  draftGenders.value = [];
  draftMinAge.value = DEFAULT_MIN_AGE;
  draftMaxAge.value = DEFAULT_MAX_AGE;
}

function handleApply() {
  const minA = Math.max(
    DEFAULT_MIN_AGE,
    Math.min(DEFAULT_MAX_AGE, Math.round(draftMinAge.value || DEFAULT_MIN_AGE)),
  );
  const maxA = Math.max(
    DEFAULT_MIN_AGE,
    Math.min(DEFAULT_MAX_AGE, Math.round(draftMaxAge.value || DEFAULT_MAX_AGE)),
  );
  emit("apply", {
    location: draftLocation.value
      ? {
          ...draftLocation.value,
          lat: roundCoarseCoord(draftLocation.value.lat),
          lng: roundCoarseCoord(draftLocation.value.lng),
        }
      : null,
    radiusKm: Math.max(1, Math.min(MAX_RADAR_RADIUS_KM, Math.round(draftRadius.value))),
    filters: {
      genders: draftGenders.value,
      minAge: Math.min(minA, maxA),
      maxAge: Math.max(minA, maxA),
    },
  });
  emit("close");
}
</script>

<template>
  <BaseModal
    :open="open"
    label="Location & Filters"
    variant="sheet"
    panel-class="max-h-[88dvh] overflow-y-auto p-5 space-y-5"
    @close="emit('close')"
  >
    <div class="mx-auto h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />

    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="font-display text-lg font-bold leading-tight">Location &amp; Filters</h2>
        <p class="text-xs text-muted-foreground">
          Distance applies to Open Nearby; gender &amp; age apply across all your active spaces.
        </p>
      </div>
      <button
        type="button"
        aria-label="Close"
        class="theme-motion grid size-11 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-surface-2 hover:text-foreground"
        @click="emit('close')"
      >
        <X class="size-4" aria-hidden="true" />
      </button>
    </div>

    <!-- GPS-Only Location & Distance (Open Nearby) -->
    <section class="space-y-3 rounded-2xl border border-border bg-surface-2/60 p-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <MapPin class="size-3.5 text-primary" aria-hidden="true" />
          <span>Open Nearby · GPS Location</span>
        </div>
        <button
          type="button"
          :disabled="geoStatus === 'locating'"
          class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
          @click="handleDetectGps"
        >
          <Loader2 v-if="geoStatus === 'locating'" class="size-3.5 animate-spin" aria-hidden="true" />
          <LocateFixed v-else class="size-3.5" aria-hidden="true" />
          <span>
            {{
              geoStatus === "locating"
                ? "Detecting…"
                : draftLocation
                  ? "Refresh GPS"
                  : "Detect GPS"
            }}
          </span>
        </button>
      </div>

      <div
        v-if="draftLocation"
        class="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs"
      >
        <span class="truncate font-semibold text-foreground">{{ draftLocation.label }}</span>
        <span class="shrink-0 font-mono text-[11px] text-primary tabular-nums">~1.1 km grid</span>
      </div>
      <p v-else class="text-xs leading-relaxed text-muted-foreground">
        {{
          hasOpenActive
            ? "Location is required to see or appear to Open Nearby visitors. Hosted venue spaces you joined via QR still work without GPS."
            : "Open Nearby is currently paused. Set your area via GPS or address search anytime you want to browse nearby."
        }}
      </p>

      <!-- Desktop / Fallback Address Search (rounded immediately to ~1.1 km) -->
      <div class="space-y-1.5">
        <div class="relative flex items-center">
          <Search
            class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            v-model="placeQuery"
            type="text"
            placeholder="Or search city, neighborhood, or café (OpenStreetMap)…"
            class="min-h-10 w-full rounded-xl border border-border bg-background pl-8 pr-8 text-xs text-foreground outline-none focus-visible:border-ring"
          />
          <Loader2
            v-if="searchingPlaces"
            class="absolute right-3 size-3.5 animate-spin text-primary"
            aria-hidden="true"
          />
        </div>

        <ul
          v-if="placeSuggestions.length > 0"
          class="max-h-40 divide-y divide-border/60 overflow-y-auto rounded-xl border border-border bg-card shadow-sm"
        >
          <li v-for="item in placeSuggestions" :key="item.id">
            <button
              type="button"
              class="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-secondary/70"
              @click="handleSelectPlaceSuggestion(item)"
            >
              <MapPin class="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
              <span class="min-w-0 flex-1">
                <span class="block truncate font-semibold text-foreground">{{ item.label }}</span>
                <span v-if="item.subtitle" class="block truncate text-[10px] text-muted-foreground">
                  {{ item.subtitle }}
                </span>
              </span>
            </button>
          </li>
        </ul>
      </div>

      <!-- Privacy & Anti-Abuse Guarantee -->
      <div class="flex items-start gap-2 rounded-xl border border-border bg-background/80 p-3 text-[11px] leading-relaxed text-muted-foreground">
        <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
        <p>
          <strong class="font-semibold text-foreground">We do NOT store precise GPS coordinates.</strong>
          Device GPS detection prevents location spoofing, and your location is immediately rounded
          to 2 decimal places (approx. 1.1 km accuracy) to protect your exact home address.
        </p>
      </div>

      <!-- Distance Radius (1–50 km) -->
      <div class="space-y-2 border-t border-border pt-3">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-foreground">Open Nearby max distance</span>
          <span class="font-mono font-semibold text-primary tabular-nums">
            {{ draftRadius }} km
          </span>
        </div>
        <input
          v-model.number="draftRadius"
          type="range"
          min="1"
          :max="MAX_RADAR_RADIUS_KM"
          step="1"
          aria-label="Maximum distance in kilometers"
          class="h-6 w-full cursor-pointer accent-[var(--color-primary)]"
        />
        <div class="grid grid-cols-4 gap-1.5">
          <button
            v-for="km in RADIUS_PRESETS"
            :key="km"
            type="button"
            :class="
              cn(
                'min-h-10 rounded-lg border text-xs font-medium tabular-nums transition-colors',
                draftRadius === km
                  ? 'border-primary bg-primary text-primary-foreground'
                  : 'border-border bg-background text-muted-foreground hover:text-foreground',
              )
            "
            @click="draftRadius = km"
          >
            {{ km }} km
          </button>
        </div>
      </div>
    </section>

    <!-- Gender Filter (All Active Spaces) -->
    <section class="space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-foreground">Show me (all active spaces)</span>
        <span class="text-muted-foreground">
          {{ draftGenders.length === 0 ? "Everyone" : `${draftGenders.length} selected` }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-2 sm:grid-cols-5">
        <button
          type="button"
          :class="
            cn(
              'min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors',
              draftGenders.length === 0
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground',
            )
          "
          @click="draftGenders = []"
        >
          Everyone
        </button>
        <button
          v-for="g in GENDER_LIST"
          :key="g"
          type="button"
          :class="
            cn(
              'min-h-11 rounded-xl border px-3 text-xs font-semibold transition-colors',
              draftGenders.includes(g)
                ? 'border-primary bg-primary text-primary-foreground'
                : 'border-border bg-surface-2 text-muted-foreground hover:text-foreground',
            )
          "
          @click="toggleGender(g)"
        >
          {{ GENDER_LABELS[g] }}
        </button>
      </div>
    </section>

    <!-- Age Range Filter (All Active Spaces) -->
    <section class="space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-foreground">Age range (all active spaces)</span>
        <span class="font-mono text-muted-foreground tabular-nums">
          {{ Math.min(draftMinAge, draftMaxAge) }} – {{ Math.max(draftMinAge, draftMaxAge) }}
        </span>
      </div>
      <div class="grid grid-cols-2 gap-3">
        <div>
          <label for="filter-min-age" class="mb-1 block text-[11px] text-muted-foreground">
            Min age
          </label>
          <input
            id="filter-min-age"
            v-model.number="draftMinAge"
            type="number"
            :min="DEFAULT_MIN_AGE"
            :max="DEFAULT_MAX_AGE"
            class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm tabular-nums text-foreground outline-none focus:border-ring"
          />
        </div>
        <div>
          <label for="filter-max-age" class="mb-1 block text-[11px] text-muted-foreground">
            Max age
          </label>
          <input
            id="filter-max-age"
            v-model.number="draftMaxAge"
            type="number"
            :min="DEFAULT_MIN_AGE"
            :max="DEFAULT_MAX_AGE"
            class="min-h-11 w-full rounded-xl border border-border bg-surface-2 px-3 text-sm tabular-nums text-foreground outline-none focus:border-ring"
          />
        </div>
      </div>
    </section>

    <!-- Footer Actions -->
    <div class="flex items-center gap-2 pt-1">
      <button
        type="button"
        class="theme-motion inline-flex min-h-12 items-center justify-center gap-1.5 rounded-xl border border-border bg-surface-2 px-4 text-xs font-semibold text-muted-foreground hover:text-foreground"
        @click="handleReset"
      >
        <RotateCcw class="size-3.5" aria-hidden="true" />
        <span>Reset</span>
      </button>
      <button
        type="button"
        class="theme-motion inline-flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
        @click="handleApply"
      >
        <Check class="size-4" aria-hidden="true" />
        <span>Apply Filters</span>
      </button>
    </div>
  </BaseModal>
</template>
