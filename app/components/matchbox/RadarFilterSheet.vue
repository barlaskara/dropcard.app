<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import {
  Check,
  LocateFixed,
  Loader2,
  MapPin,
  RotateCcw,
  Search,
  X,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import BaseModal from "~/components/BaseModal.vue";
import { useGeolocation } from "~/composables/useGeolocation";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  GENDER_LABELS,
  MAX_RADAR_RADIUS_KM,
  type GenderOption,
  type RadarFilters,
  type RadarLocation,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

interface LocationSuggestion {
  id: string;
  label: string;
  subtitle: string;
  lat: number;
  lng: number;
}

const props = defineProps<{
  open: boolean;
  isOpenNearby: boolean;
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

const { requestLocation, status: geoStatus, error: geoError } = useGeolocation();

const draftLocation = ref<RadarLocation | null>(props.location);
const draftRadius = ref<number>(props.radiusKm || DEFAULT_RADAR_RADIUS_KM);
const draftGenders = ref<GenderOption[]>([...(props.filters?.genders ?? [])]);
const draftMinAge = ref<number>(props.filters?.minAge ?? DEFAULT_MIN_AGE);
const draftMaxAge = ref<number>(props.filters?.maxAge ?? DEFAULT_MAX_AGE);

const searchQuery = ref("");
const searchResults = ref<LocationSuggestion[]>([]);
const searching = ref(false);
let searchTimer: ReturnType<typeof setTimeout> | null = null;

watch(
  () => props.open,
  (isOpen) => {
    if (!isOpen) return;
    draftLocation.value = props.location ? { ...props.location } : null;
    draftRadius.value = props.radiusKm || DEFAULT_RADAR_RADIUS_KM;
    draftGenders.value = [...(props.filters?.genders ?? [])];
    draftMinAge.value = props.filters?.minAge ?? DEFAULT_MIN_AGE;
    draftMaxAge.value = props.filters?.maxAge ?? DEFAULT_MAX_AGE;
    searchQuery.value = "";
    searchResults.value = [];
  },
);

watch(searchQuery, (q) => {
  if (searchTimer) clearTimeout(searchTimer);
  const trimmed = q.trim();
  if (trimmed.length < 2) {
    searchResults.value = [];
    searching.value = false;
    return;
  }
  searching.value = true;
  searchTimer = setTimeout(async () => {
    try {
      const params = new URLSearchParams({ query: trimmed });
      if (draftLocation.value) {
        params.set("biasLat", String(draftLocation.value.lat));
        params.set("biasLng", String(draftLocation.value.lng));
      }
      const res = await $fetch<{ results: LocationSuggestion[] }>(
        `/api/location/search?${params.toString()}`,
      );
      searchResults.value = res?.results ?? [];
    } catch {
      searchResults.value = [];
    } finally {
      searching.value = false;
    }
  }, 320);
});

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

async function handleDetectGps() {
  const coords = await requestLocation();
  if (!coords) {
    if (geoError.value) toast.error(geoError.value);
    return;
  }
  let label = "Current area";
  try {
    const rev = await $fetch<{ label: string | null }>(
      `/api/location/reverse?lat=${encodeURIComponent(coords.lat)}&lng=${encodeURIComponent(coords.lng)}`,
    );
    if (rev?.label) label = rev.label;
  } catch {
    // keep fallback label
  }
  draftLocation.value = { lat: coords.lat, lng: coords.lng, label };
  searchQuery.value = "";
  searchResults.value = [];
  toast.success(`Location set to ${label}`);
}

function pickSuggestion(item: LocationSuggestion) {
  const fullLabel = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]?.trim()}`
    : item.label;
  draftLocation.value = {
    lat: item.lat,
    lng: item.lng,
    label: fullLabel.slice(0, 60),
  };
  searchQuery.value = "";
  searchResults.value = [];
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
  const minA = Math.max(DEFAULT_MIN_AGE, Math.min(DEFAULT_MAX_AGE, Math.round(draftMinAge.value || DEFAULT_MIN_AGE)));
  const maxA = Math.max(DEFAULT_MIN_AGE, Math.min(DEFAULT_MAX_AGE, Math.round(draftMaxAge.value || DEFAULT_MAX_AGE)));
  emit("apply", {
    location: draftLocation.value,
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
    label="Discovery Location & Filters"
    variant="sheet"
    panel-class="max-h-[88dvh] overflow-y-auto p-5 space-y-5"
    @close="emit('close')"
  >
    <div class="mx-auto h-1.5 w-10 rounded-full bg-border" aria-hidden="true" />

    <div class="flex items-center justify-between gap-3">
      <div>
        <h2 class="font-display text-lg font-bold leading-tight">Location &amp; Filters</h2>
        <p class="text-xs text-muted-foreground">
          {{
            isOpenNearby
              ? "Set your area and choose who appears on Open Nearby Radar."
              : "Filter visitors in this space by gender and age."
          }}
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

    <!-- Location & Radius (Open Nearby) -->
    <section v-if="isOpenNearby" class="space-y-3 rounded-2xl border border-border bg-surface-2/60 p-4">
      <div class="flex items-center justify-between gap-2">
        <div class="flex items-center gap-1.5 text-xs font-semibold text-foreground">
          <MapPin class="size-3.5 text-primary" aria-hidden="true" />
          <span>Your Discovery Area</span>
        </div>
        <button
          type="button"
          :disabled="geoStatus === 'locating'"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-primary px-3 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
          @click="handleDetectGps"
        >
          <Loader2 v-if="geoStatus === 'locating'" class="size-3.5 animate-spin" aria-hidden="true" />
          <LocateFixed v-else class="size-3.5" aria-hidden="true" />
          <span>{{ geoStatus === "locating" ? "Locating…" : "Use GPS" }}</span>
        </button>
      </div>

      <div
        v-if="draftLocation"
        class="flex items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/10 px-3 py-2 text-xs"
      >
        <span class="truncate font-medium text-foreground">{{ draftLocation.label }}</span>
        <span class="shrink-0 text-[11px] text-muted-foreground">Exact pin hidden</span>
      </div>
      <p v-else class="text-xs text-muted-foreground">
        No location set yet. Tap <strong class="text-foreground">Use GPS</strong> or search your
        city or neighborhood below.
      </p>

      <!-- Manual City / Address Search -->
      <div class="relative">
        <Search
          class="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search city, neighborhood, or street…"
          aria-label="Search city or address"
          class="min-h-11 w-full rounded-xl border border-border bg-background pl-9 pr-9 text-sm text-foreground outline-none focus:border-ring"
        />
        <Loader2
          v-if="searching"
          class="absolute right-3 top-1/2 size-4 -translate-y-1/2 animate-spin text-muted-foreground"
          aria-hidden="true"
        />
      </div>

      <ul
        v-if="searchResults.length > 0"
        class="divide-y divide-border overflow-hidden rounded-xl border border-border bg-background"
      >
        <li v-for="item in searchResults" :key="item.id">
          <button
            type="button"
            class="flex min-h-12 w-full flex-col items-start justify-center px-3 py-2 text-left hover:bg-surface-2"
            @click="pickSuggestion(item)"
          >
            <span class="text-xs font-semibold text-foreground">{{ item.label }}</span>
            <span v-if="item.subtitle" class="line-clamp-1 text-[11px] text-muted-foreground">
              {{ item.subtitle }}
            </span>
          </button>
        </li>
      </ul>

      <!-- Distance Radius (1–50 km) -->
      <div class="space-y-2 border-t border-border pt-3">
        <div class="flex items-center justify-between text-xs">
          <span class="font-semibold text-foreground">Maximum distance</span>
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
                'min-h-9 rounded-lg border text-xs font-medium tabular-nums transition-colors',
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

    <!-- Gender Filter -->
    <section class="space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-foreground">Show me</span>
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

    <!-- Age Range Filter -->
    <section class="space-y-2">
      <div class="flex items-center justify-between text-xs">
        <span class="font-semibold text-foreground">Age range</span>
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
