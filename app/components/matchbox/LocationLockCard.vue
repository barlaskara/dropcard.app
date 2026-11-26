<script setup lang="ts">
import { ref, watch, onUnmounted } from "vue";
import type { LocationSuggestion } from "@dropnote/contracts";
import { LocationPickerCard } from "@dropnote/ui";
import { apiClient } from "~/adapters/web/apiClient";
import type { GeoCoords, GeoSource, GeoStatus } from "~/composables/useGeolocation";

const props = withDefaults(
  defineProps<{
    pinLocation: boolean;
    geoStatus: GeoStatus;
    geoCoords: GeoCoords | null;
    geoSource: GeoSource;
    geoError: string | null;
    description?: string;
  }>(),
  {
    description: "Require scanners to be physically nearby to unlock this Note.",
  },
);

const radiusM = defineModel<number>("radiusM", { required: true });
const locationLabel = defineModel<string>("locationLabel", { required: true });

const emit = defineEmits<{
  togglePinLocation: [];
  requestGps: [];
  selectOsmLocation: [coords: GeoCoords, label: string];
}>();

const searchQuery = ref("");
const suggestions = ref<LocationSuggestion[]>([]);
const isSearching = ref(false);
const hasSearched = ref(false);

let requestId = 0;
let debounceTimer: ReturnType<typeof setTimeout> | null = null;

onUnmounted(() => {
  if (debounceTimer) clearTimeout(debounceTimer);
});

watch(
  [searchQuery, () => props.pinLocation, () => props.geoCoords?.lat, () => props.geoCoords?.lng],
  ([q, pinned]) => {
    if (debounceTimer) clearTimeout(debounceTimer);
    if (!pinned) return;
    const trimmed = q.trim();
    if (trimmed.length < 2) {
      suggestions.value = [];
      isSearching.value = false;
      hasSearched.value = false;
      return;
    }

    const reqId = ++requestId;
    isSearching.value = true;

    debounceTimer = setTimeout(() => {
      void (async () => {
        try {
          const res = await apiClient.location.search({
            query: trimmed,
            biasLat: props.geoCoords?.lat ?? undefined,
            biasLng: props.geoCoords?.lng ?? undefined,
          });
          if (reqId !== requestId) return;
          suggestions.value = res.results;
          hasSearched.value = true;
        } catch {
          if (reqId !== requestId) return;
          suggestions.value = [];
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

function handleSelectSuggestion(item: LocationSuggestion) {
  const formattedLabel = item.subtitle
    ? `${item.label}, ${item.subtitle.split(",")[0]!.trim()}`
    : item.label;
  emit("selectOsmLocation", { lat: item.lat, lng: item.lng }, formattedLabel.slice(0, 60));
  suggestions.value = [];
  hasSearched.value = false;
}

function handleClearSearch() {
  suggestions.value = [];
  hasSearched.value = false;
}
</script>

<template>
  <LocationPickerCard
    v-model:radius-m="radiusM"
    v-model:location-label="locationLabel"
    v-model:search-query="searchQuery"
    :pin-location="pinLocation"
    :geo-status="geoStatus"
    :geo-coords="geoCoords"
    :geo-source="geoSource"
    :geo-error="geoError"
    :description="description"
    :suggestions="suggestions"
    :is-searching="isSearching"
    :has-searched="hasSearched"
    @toggle-pin-location="emit('togglePinLocation')"
    @request-gps="emit('requestGps')"
    @select-suggestion="handleSelectSuggestion"
    @clear-search="handleClearSearch"
  />
</template>
