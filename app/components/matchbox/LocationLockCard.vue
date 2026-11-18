<script setup lang="ts">
import { ref, watch, onMounted, onUnmounted } from "vue";
import {
  CheckCircle2,
  Loader2,
  LocateFixed,
  MapPin,
  Search,
  X,
} from "lucide-vue-next";
import { apiGet } from "~/utils/api";
import type { GeoCoords, GeoSource, GeoStatus } from "~/composables/useGeolocation";
import { cn } from "~~/shared/utils";

interface OsmLocationSuggestion {
  id: string;
  label: string;
  subtitle: string;
  displayName: string;
  lat: number;
  lng: number;
}

const props = withDefaults(
  defineProps<{
    pinLocation: boolean;
    radiusM: number;
    locationLabel: string;
    geoStatus: GeoStatus;
    geoCoords: GeoCoords | null;
    geoSource: GeoSource;
    geoError: string | null;
    description?: string;
  }>(),
  {
    description: "Require scanners to be physically nearby to unlock this Spark.",
  },
);

const emit = defineEmits<{
  togglePinLocation: [];
  "update:radiusM": [radius: number];
  "update:locationLabel": [label: string];
  requestGps: [];
  selectOsmLocation: [coords: GeoCoords, label: string];
}>();

const query = ref("");
const results = ref<OsmLocationSuggestion[]>([]);
const isSearching = ref(false);
const isDropdownOpen = ref(false);
const hasSearched = ref(false);
const activeIndex = ref(-1);

const containerRef = ref<HTMLDivElement | null>(null);
let requestId = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

function handlePointerDown(e: MouseEvent) {
  if (containerRef.value && !containerRef.value.contains(e.target as Node)) {
    isDropdownOpen.value = false;
  }
}

onMounted(() => {
  document.addEventListener("mousedown", handlePointerDown);
});

onUnmounted(() => {
  document.removeEventListener("mousedown", handlePointerDown);
  if (debounceTimer) clearTimeout(debounceTimer);
});

watch(
  [query, () => props.pinLocation, () => props.geoCoords?.lat, () => props.geoCoords?.lng],
  ([q, pinned]) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (!pinned) return;
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      results.value = [];
      isSearching.value = false;
      hasSearched.value = false;
      activeIndex.value = -1;
      return;
    }

    const reqId = ++requestId;
    isSearching.value = true;

    debounceTimer = setTimeout(() => {
      void (async () => {
        try {
          const res = await apiGet<{ results: OsmLocationSuggestion[] }>("/api/location/search", {
            query: trimmed,
            biasLat: props.geoCoords?.lat ?? undefined,
            biasLng: props.geoCoords?.lng ?? undefined,
          });
          if (reqId !== requestId) return;
          results.value = res.results;
          hasSearched.value = true;
          isDropdownOpen.value = true;
          activeIndex.value = res.results.length > 0 ? 0 : -1;
        } catch {
          if (reqId !== requestId) return;
          results.value = [];
          hasSearched.value = true;
        } finally {
          if (reqId === requestId) {
            isSearching.value = false;
          }
        }
      })();
    }, 280);
  },
);

function handlePickSuggestion(item: OsmLocationSuggestion) {
  const formattedLabel = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]!.trim()}`
    : item.label;
  const cleanLabel = formattedLabel.slice(0, 60);
  emit("selectOsmLocation", { lat: item.lat, lng: item.lng }, cleanLabel);
  query.value = item.label;
  results.value = [];
  isDropdownOpen.value = false;
  hasSearched.value = false;
  activeIndex.value = -1;
}

function handleKeyDown(e: KeyboardEvent) {
  if (!isDropdownOpen.value || results.value.length === 0) return;
  if (e.key === "ArrowDown") {
    e.preventDefault();
    activeIndex.value = (activeIndex.value + 1) % results.value.length;
  } else if (e.key === "ArrowUp") {
    e.preventDefault();
    activeIndex.value = (activeIndex.value - 1 + results.value.length) % results.value.length;
  } else if (e.key === "Enter" && activeIndex.value >= 0 && results.value[activeIndex.value]) {
    e.preventDefault();
    handlePickSuggestion(results.value[activeIndex.value]!);
  } else if (e.key === "Escape") {
    isDropdownOpen.value = false;
  }
}
</script>

<template>
  <div class="space-y-3 rounded-2xl border border-border bg-secondary/40 p-3.5">
    <div class="flex items-center justify-between gap-3">
      <div class="flex items-start gap-2.5">
        <MapPin class="mt-0.5 size-4 shrink-0 text-primary" aria-hidden="true" />
        <div>
          <p class="text-xs font-bold text-foreground">Location Lock (Optional)</p>
          <p class="text-[11px] leading-snug text-muted-foreground">{{ description }}</p>
        </div>
      </div>
      <button
        type="button"
        role="switch"
        :aria-checked="pinLocation"
        :class="
          cn(
            'theme-motion min-h-8 shrink-0 rounded-xl border px-3 text-xs font-bold',
            pinLocation
              ? 'border-primary bg-primary text-primary-foreground'
              : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )
        "
        @click="emit('togglePinLocation')"
      >
        {{ pinLocation ? "On" : "Off" }}
      </button>
    </div>

    <div v-if="pinLocation" class="space-y-3 border-t border-border/80 pt-3">
      <div class="flex flex-wrap items-center justify-between gap-2 text-[11px]">
        <div class="min-w-0 flex-1">
          <span
            v-if="geoStatus === 'locating'"
            class="inline-flex items-center gap-1.5 text-muted-foreground"
          >
            <Loader2 class="size-3.5 shrink-0 animate-spin text-primary" aria-hidden="true" />
            <span>Detecting device GPS…</span>
          </span>
          <span
            v-else-if="geoCoords"
            class="inline-flex flex-wrap items-center gap-1.5 font-mono text-emerald-600 dark:text-emerald-400"
          >
            <CheckCircle2 class="size-3.5 shrink-0" aria-hidden="true" />
            <span>
              {{ geoSource === "search" ? "Pinned via OSM" : "Pinned via GPS" }}
              {{ geoSource === "gps" && geoCoords.accuracyM ? ` (±${geoCoords.accuracyM}m)` : "" }}
            </span>
            <span class="text-[10px] text-muted-foreground">
              {{ geoCoords.lat.toFixed(4) }}, {{ geoCoords.lng.toFixed(4) }}
            </span>
          </span>
          <span v-else-if="geoStatus === 'error'" class="text-destructive">
            {{ geoError || "GPS unavailable — search an address below." }}
          </span>
          <span v-else class="text-muted-foreground">
            Use GPS or type an address below to pin.
          </span>
        </div>

        <button
          type="button"
          :disabled="geoStatus === 'locating'"
          class="theme-motion inline-flex min-h-8 shrink-0 items-center gap-1.5 rounded-xl border border-border bg-card px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
          @click="emit('requestGps')"
        >
          <LocateFixed class="size-3.5 text-primary" aria-hidden="true" />
          <span>{{ geoStatus === "locating" ? "Locating…" : "Use My GPS" }}</span>
        </button>
      </div>

      <p v-if="geoError && geoCoords" class="text-[11px] text-amber-600 dark:text-amber-400">
        {{ geoError }}
      </p>

      <div ref="containerRef" class="relative space-y-1">
        <label
          for="osm-location-search"
          class="flex items-center justify-between text-[11px] font-medium text-muted-foreground"
        >
          <span>Or search address / place</span>
          <span class="font-mono text-[10px] opacity-75">OpenStreetMap</span>
        </label>

        <div class="relative flex items-center">
          <Search
            class="pointer-events-none absolute left-3 size-3.5 text-muted-foreground"
            aria-hidden="true"
          />
          <input
            id="osm-location-search"
            type="text"
            autocomplete="off"
            :value="query"
            placeholder="Type street, café, park, or campus…"
            class="min-h-10 w-full rounded-xl border border-border bg-background py-2 pr-8 pl-8.5 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
            @input="
              query = ($event.target as HTMLInputElement).value;
              if (query.trim().length >= 2) isDropdownOpen = true;
            "
            @focus="
              if (results.length > 0 || hasSearched) isDropdownOpen = true;
            "
            @keydown="handleKeyDown"
          />
          <Loader2
            v-if="isSearching"
            class="pointer-events-none absolute right-2.5 size-3.5 animate-spin text-primary"
            aria-hidden="true"
          />
          <button
            v-else-if="query"
            type="button"
            aria-label="Clear address search"
            class="absolute right-2 rounded-md p-0.5 text-muted-foreground hover:text-foreground"
            @click="
              query = '';
              results = [];
              hasSearched = false;
              isDropdownOpen = false;
            "
          >
            <X class="size-3.5" aria-hidden="true" />
          </button>
        </div>

        <div
          v-if="isDropdownOpen && (results.length > 0 || (hasSearched && !isSearching))"
          role="listbox"
          aria-label="OpenStreetMap address suggestions"
          class="absolute right-0 left-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-xl border border-border bg-card shadow-lift"
        >
          <ul v-if="results.length > 0" class="divide-y divide-border/60 py-1">
            <li
              v-for="(item, idx) in results"
              :key="item.id"
              role="option"
              :aria-selected="idx === activeIndex"
            >
              <button
                type="button"
                :class="
                  cn(
                    'flex w-full items-start gap-2.5 px-3 py-2 text-left text-xs transition-colors',
                    idx === activeIndex
                      ? 'bg-primary/10 text-foreground'
                      : 'text-foreground hover:bg-secondary/70',
                  )
                "
                @mousedown.prevent="handlePickSuggestion(item)"
                @mouseenter="activeIndex = idx"
              >
                <MapPin class="mt-0.5 size-3.5 shrink-0 text-primary" aria-hidden="true" />
                <span class="min-w-0 flex-1">
                  <span class="block truncate font-semibold">{{ item.label }}</span>
                  <span
                    v-if="item.subtitle"
                    class="block truncate text-[11px] text-muted-foreground"
                  >
                    {{ item.subtitle }}
                  </span>
                </span>
              </button>
            </li>
          </ul>
          <div v-else class="px-3 py-2.5 text-[11px] text-muted-foreground">
            No matching places found on OpenStreetMap. Try adding a city or street name.
          </div>
        </div>
      </div>

      <div class="space-y-1">
        <span class="block text-[11px] font-medium text-muted-foreground">
          Allowed scan radius
        </span>
        <div class="flex gap-1.5">
          <button
            v-for="r in [100, 300, 1000]"
            :key="r"
            type="button"
            :class="
              cn(
                'theme-motion min-h-8 flex-1 rounded-xl border text-[11px] font-semibold',
                radiusM === r
                  ? 'border-primary/60 bg-primary/15 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )
            "
            @click="emit('update:radiusM', r)"
          >
            {{ r >= 1000 ? `${r / 1000} km` : `${r} m` }}
          </button>
        </div>
      </div>

      <div class="space-y-1">
        <label for="spark-spot-hint" class="block text-[11px] font-medium text-muted-foreground">
          Spot label shown to scanners (optional)
        </label>
        <input
          id="spark-spot-hint"
          type="text"
          maxlength="60"
          :value="locationLabel"
          placeholder="e.g. Blue Bottle Patio, Main Stage, Library 2F"
          class="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-ring placeholder:text-muted-foreground/60"
          @input="emit('update:locationLabel', ($event.target as HTMLInputElement).value)"
        />
      </div>
    </div>
  </div>
</template>
