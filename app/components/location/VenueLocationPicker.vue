<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from "vue";
import type { LocationSuggestion } from "@dropnote/contracts";
import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { formatCoordsShort, isLowAccuracyGps } from "~/features/location/geo";
import { reverseGeocodeLabel, useUserLocation } from "~/features/location/useUserLocation";
import LeafletMapCanvas, { type MapMarkerItem } from "~/features/map/LeafletMapCanvas.vue";

const props = withDefaults(
  defineProps<{
    lat: number | null;
    lng: number | null;
    radiusM?: number;
    venueLabel?: string;
    heightClass?: string;
  }>(),
  {
    radiusM: 300,
    venueLabel: "Venue location",
    heightClass: "h-52 sm:h-60",
  },
);

const emit = defineEmits<{
  "update:lat": [val: number | null];
  "update:lng": [val: number | null];
  pickedAddress: [payload: { label: string }];
}>();

const {
  location: sharedLocation,
  status: geoStatus,
  error: geoError,
  detectGps,
  searchPlaces,
} = useUserLocation();

const searchQuery = ref("");
const suggestions = ref<LocationSuggestion[]>([]);
const searching = ref(false);
const hasSearched = ref(false);
const resolvedLabel = ref<string | null>(null);
const lastAccuracyM = ref<number | null>(null);
const usedGps = ref(false);

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSeq = 0;
let reverseSeq = 0;

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

const hasCoords = computed(
  () =>
    typeof props.lat === "number" &&
    typeof props.lng === "number" &&
    Number.isFinite(props.lat) &&
    Number.isFinite(props.lng),
);

const mapCenter = computed<{ lat: number; lng: number }>(() => {
  if (hasCoords.value) {
    return { lat: props.lat!, lng: props.lng! };
  }
  if (sharedLocation.value) {
    return { lat: sharedLocation.value.lat, lng: sharedLocation.value.lng };
  }
  return { lat: 47.3769, lng: 8.5417 };
});

const mapMarkers = computed<MapMarkerItem[]>(() => {
  if (!hasCoords.value) return [];
  const r = props.radiusM > 0 ? props.radiusM : 300;
  return [
    {
      id: "venue-pin",
      label: props.venueLabel.trim() || resolvedLabel.value || "Venue",
      badgeText: `${r}m`,
      tone: "mine",
      lat: props.lat!,
      lng: props.lng!,
      radiusM: r,
      active: true,
    },
  ];
});

const showLowAccuracyHint = computed(() =>
  usedGps.value && isLowAccuracyGps("gps", lastAccuracyM.value),
);

watch(
  () => [props.lat, props.lng] as const,
  ([lat, lng]) => {
    if (typeof lat === "number" && typeof lng === "number" && !resolvedLabel.value) {
      const seq = ++reverseSeq;
      void reverseGeocodeLabel(lat, lng).then((label) => {
        if (seq === reverseSeq && label) {
          resolvedLabel.value = label;
        }
      });
    }
    if (lat == null || lng == null) {
      resolvedLabel.value = null;
      usedGps.value = false;
      lastAccuracyM.value = null;
    }
  },
  { immediate: true },
);

watch(searchQuery, (q) => {
  if (searchTimer) clearTimeout(searchTimer);
  const trimmed = q.trim();
  if (trimmed.length < 2) {
    suggestions.value = [];
    searching.value = false;
    hasSearched.value = false;
    return;
  }

  const seq = ++searchSeq;
  searching.value = true;
  searchTimer = setTimeout(() => {
    void (async () => {
      try {
        const res = await searchPlaces(trimmed);
        if (seq !== searchSeq) return;
        suggestions.value = res;
        hasSearched.value = true;
      } catch {
        if (seq !== searchSeq) return;
        suggestions.value = [];
        hasSearched.value = true;
      } finally {
        if (seq === searchSeq) searching.value = false;
      }
    })();
  }, 280);
});

async function handleUseGps() {
  const next = await detectGps({ forceFresh: true, syncToRadar: false });
  if (!next) {
    if (geoError.value) toast.error(geoError.value);
    return;
  }
  usedGps.value = true;
  lastAccuracyM.value = next.accuracyM ?? null;
  resolvedLabel.value = next.label ?? null;
  emit("update:lat", next.lat);
  emit("update:lng", next.lng);
  if (next.label) {
    emit("pickedAddress", { label: next.label });
  }
  toast.success("Venue coordinates updated from GPS.");
}

function handleSelectPlace(item: LocationSuggestion) {
  const formattedLabel = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]!.trim()}`
    : item.label;
  usedGps.value = false;
  lastAccuracyM.value = null;
  resolvedLabel.value = formattedLabel;
  emit("update:lat", item.lat);
  emit("update:lng", item.lng);
  emit("pickedAddress", { label: formattedLabel });
  suggestions.value = [];
  searchQuery.value = "";
  hasSearched.value = false;
  toast.success(`Pinned venue at ${formattedLabel}`);
}

function handlePickMap(picked: { lat: number; lng: number }) {
  usedGps.value = false;
  lastAccuracyM.value = null;
  resolvedLabel.value = null;
  emit("update:lat", picked.lat);
  emit("update:lng", picked.lng);
  const seq = ++reverseSeq;
  void reverseGeocodeLabel(picked.lat, picked.lng).then((label) => {
    if (seq === reverseSeq && label) {
      resolvedLabel.value = label;
      emit("pickedAddress", { label });
    }
  });
  toast.success("Pinned venue spot on map.");
}

function handleClearPin() {
  usedGps.value = false;
  lastAccuracyM.value = null;
  resolvedLabel.value = null;
  emit("update:lat", null);
  emit("update:lng", null);
}
</script>

<template>
  <div class="space-y-2.5 rounded-xl border border-border bg-secondary/25 p-3 text-xs">
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <MapPin class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span v-if="hasCoords" class="font-semibold text-foreground">
            {{ resolvedLabel || formatCoordsShort(lat!, lng!) }}
          </span>
          <span v-else class="text-muted-foreground">
            Tap the map, search an address, or use GPS to set venue location
          </span>
        </div>
        <p v-if="hasCoords" class="font-mono text-[10px] text-muted-foreground tabular-nums">
          {{ formatCoordsShort(lat!, lng!) }} · Geofence {{ radiusM }}m
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          :disabled="geoStatus === 'locating'"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
          @click="void handleUseGps()"
        >
          <Loader2
            v-if="geoStatus === 'locating'"
            class="size-3 animate-spin text-primary"
            aria-hidden="true"
          />
          <LocateFixed v-else class="size-3 text-primary" aria-hidden="true" />
          <span>{{ geoStatus === "locating" ? "Locating…" : "Use My GPS" }}</span>
        </button>

        <button
          v-if="hasCoords"
          type="button"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2 text-[11px] font-semibold text-muted-foreground hover:text-foreground"
          @click="handleClearPin"
        >
          <X class="size-3" aria-hidden="true" />
          <span>Clear</span>
        </button>
      </div>
    </div>

    <div
      v-if="showLowAccuracyHint"
      class="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-foreground"
    >
      Browser location is approximate (±{{ Math.round(lastAccuracyM ?? 0) }} m) — search the
      street address or tap the map to pinpoint your entrance.
    </div>

    <div class="space-y-1.5">
      <div class="relative flex items-center">
        <Search
          class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search venue street, plaza, or city via OpenStreetMap…"
          class="min-h-9 w-full rounded-lg border border-border bg-background pl-8 pr-8 text-xs text-foreground outline-none focus-visible:border-ring"
        />
        <Loader2
          v-if="searching"
          class="absolute right-2.5 size-3.5 animate-spin text-primary"
          aria-hidden="true"
        />
      </div>

      <ul
        v-if="suggestions.length > 0"
        class="max-h-40 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border bg-card shadow-sm"
      >
        <li v-for="item in suggestions" :key="item.id">
          <button
            type="button"
            class="flex w-full items-start gap-2 px-3 py-2 text-left text-xs hover:bg-secondary/70"
            @click="handleSelectPlace(item)"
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

      <p v-else-if="hasSearched && !searching" class="text-[11px] text-muted-foreground">
        No matching places found on OpenStreetMap.
      </p>
    </div>

    <ClientOnly>
      <LeafletMapCanvas
        :center="mapCenter"
        :zoom="hasCoords ? 16 : 13"
        :markers="mapMarkers"
        :interactive-pin="true"
        :selected-id="hasCoords ? 'venue-pin' : null"
        :height-class="heightClass"
        @pick-location="handlePickMap"
      />
    </ClientOnly>
  </div>
</template>
