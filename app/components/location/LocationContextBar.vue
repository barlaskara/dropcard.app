<script setup lang="ts">
import { onUnmounted, ref, watch } from "vue";
import type { LocationSuggestion } from "@dropnote/contracts";
import { Loader2, LocateFixed, MapPin, Search, X } from "lucide-vue-next";
import { toast } from "vue-sonner";
import { formatCoordsShort } from "~/features/location/geo";
import { useUserLocation } from "~/features/location/useUserLocation";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    allowMapPinHint?: boolean;
    compact?: boolean;
    emptyPrompt?: string;
  }>(),
  {
    allowMapPinHint: false,
    compact: false,
    emptyPrompt: "Detect GPS or search your address to set your active area.",
  },
);

const emit = defineEmits<{
  locationChanged: [coords: { lat: number; lng: number; accuracyM: number | null }];
}>();

const {
  location,
  status,
  error,
  isLowAccuracy,
  sourceBadge,
  detectGps,
  setManualLocation,
  searchPlaces,
} = useUserLocation();

const searchOpen = ref(false);
const searchQuery = ref("");
const suggestions = ref<LocationSuggestion[]>([]);
const searching = ref(false);
const hasSearched = ref(false);

let searchTimer: ReturnType<typeof setTimeout> | null = null;
let searchSeq = 0;

onUnmounted(() => {
  if (searchTimer) clearTimeout(searchTimer);
});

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

async function handleRefreshGps() {
  const next = await detectGps({ forceFresh: true });
  if (!next) {
    if (error.value) toast.error(error.value);
    return;
  }
  emit("locationChanged", { lat: next.lat, lng: next.lng, accuracyM: next.accuracyM });
}

function handleSelectPlace(item: LocationSuggestion) {
  const formattedLabel = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]!.trim()}`
    : item.label;
  const saved = setManualLocation({
    lat: item.lat,
    lng: item.lng,
    label: formattedLabel.slice(0, 60),
    source: "search",
  });
  suggestions.value = [];
  searchQuery.value = "";
  hasSearched.value = false;
  searchOpen.value = false;
  toast.success(`Location set to ${saved.label}`);
  emit("locationChanged", { lat: saved.lat, lng: saved.lng, accuracyM: null });
}
</script>

<template>
  <div
    :class="
      cn(
        'rounded-xl border border-border bg-secondary/35 text-xs',
        compact ? 'space-y-2 p-2.5' : 'space-y-2.5 p-3',
      )
    "
  >
    <div class="flex flex-wrap items-center justify-between gap-2">
      <div class="min-w-0 flex-1 space-y-0.5">
        <div class="flex flex-wrap items-center gap-1.5">
          <MapPin class="size-3.5 shrink-0 text-primary" aria-hidden="true" />
          <span v-if="location" class="truncate font-semibold text-foreground">
            {{ location.label || formatCoordsShort(location.lat, location.lng) }}
          </span>
          <span v-else class="text-muted-foreground">
            {{ emptyPrompt }}
          </span>
          <span
            v-if="location"
            class="rounded-md border border-border bg-background px-1.5 py-0.5 font-mono text-[10px] font-medium text-muted-foreground tabular-nums"
          >
            {{ sourceBadge }}
          </span>
        </div>
        <p v-if="location?.label" class="font-mono text-[10px] text-muted-foreground tabular-nums">
          {{ formatCoordsShort(location.lat, location.lng) }}
        </p>
      </div>

      <div class="flex shrink-0 items-center gap-1.5">
        <button
          type="button"
          :disabled="status === 'locating'"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary disabled:opacity-50"
          @click="void handleRefreshGps()"
        >
          <Loader2
            v-if="status === 'locating'"
            class="size-3 animate-spin text-primary"
            aria-hidden="true"
          />
          <LocateFixed v-else class="size-3 text-primary" aria-hidden="true" />
          <span>{{ status === "locating" ? "Locating…" : "GPS" }}</span>
        </button>

        <button
          type="button"
          :aria-expanded="searchOpen"
          class="inline-flex min-h-8 items-center gap-1 rounded-lg border border-border bg-background px-2.5 text-[11px] font-semibold text-foreground hover:bg-secondary"
          @click="searchOpen = !searchOpen"
        >
          <X v-if="searchOpen" class="size-3 text-muted-foreground" aria-hidden="true" />
          <Search v-else class="size-3 text-primary" aria-hidden="true" />
          <span>{{ searchOpen ? "Close" : "Search" }}</span>
        </button>
      </div>
    </div>

    <div
      v-if="isLowAccuracy && location"
      class="rounded-lg border border-amber-500/35 bg-amber-500/10 px-2.5 py-1.5 text-[11px] text-foreground"
    >
      Browser location is approximate (±{{ Math.round(location.accuracyM ?? 0) }} m) — search your
      address{{ allowMapPinHint ? " or tap the map" : "" }} to pinpoint your exact spot.
    </div>

    <div v-if="searchOpen" class="space-y-1.5 border-t border-border/70 pt-2">
      <div class="relative flex items-center">
        <Search
          class="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground"
          aria-hidden="true"
        />
        <input
          v-model="searchQuery"
          type="text"
          placeholder="Search street, café, plaza, or city…"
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
        class="max-h-44 divide-y divide-border/60 overflow-y-auto rounded-lg border border-border bg-card shadow-sm"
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
        No matching places found on OpenStreetMap. Try adding a city or street name.
      </p>
    </div>
  </div>
</template>
