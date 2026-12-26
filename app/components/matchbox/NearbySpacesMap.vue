<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { NearbySpacePinDto } from "@dropnote/contracts";
import {
  Compass,
  List,
  Loader2,
  LocateFixed,
  Map as MapIcon,
  MapPin,
  QrCode,
  RefreshCw,
  ShieldCheck,
  TicketPercent,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import LocationContextBar from "~/components/location/LocationContextBar.vue";
import PoolCategoryIcon from "~/components/matchbox/PoolCategoryIcon.vue";
import { useUserLocation } from "~/features/location/useUserLocation";
import { TTL_SPACES_NEARBY_MAP_MS } from "~/config/cacheTtls";
import LeafletMapCanvas, { type MapMarkerItem } from "~/features/map/LeafletMapCanvas.vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import {
  dedupeInflight,
  readViewCache,
  writeViewCache,
} from "~/utils/view-cache";
import { POOL_CATEGORY_LABELS, type PoolCategory } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

const NEARBY_SPACES_CACHE_PREFIX = "spaces:nearby:";

const {
  coords: userCoords,
  status: geoStatus,
  error: geoError,
  ensureLocation,
  detectGps,
  setManualLocation,
} = useUserLocation();
const radiusKm = useState<number>("dn:spaces:nearby:radius", () => 10);
const viewMode = useState<"map" | "list">("dn:spaces:nearby:view", () => "map");
const loading = ref(false);
const loadError = ref<string | null>(null);
const spaces = ref<NearbySpacePinDto[]>([]);
const selectedSpaceId = ref<string | null>(null);
const pinMode = ref(false);
let requestSeq = 0;

if (userCoords.value) {
  const initialKey = `${NEARBY_SPACES_CACHE_PREFIX}${userCoords.value.lat.toFixed(3)},${userCoords.value.lng.toFixed(3)}:${radiusKm.value}`;
  const cachedInitial = readViewCache<NearbySpacePinDto[]>(initialKey, TTL_SPACES_NEARBY_MAP_MS);
  if (cachedInitial) {
    applySpaces(cachedInitial.data);
  }
}

const selectedSpace = computed(
  () => spaces.value.find((s) => s.id === selectedSpaceId.value) ?? spaces.value[0] ?? null,
);

const mapCenter = computed(() => {
  const selected = spaces.value.find((s) => s.id === selectedSpaceId.value);
  if (selected) return { lat: selected.lat, lng: selected.lng };
  if (userCoords.value) return userCoords.value;
  return { lat: 47.3769, lng: 8.5417 };
});

const mapMarkers = computed<MapMarkerItem[]>(() =>
  spaces.value.map((s) => ({
    id: s.id,
    label: s.name,
    count: s.liveVisitors,
    lat: s.lat,
    lng: s.lng,
    radiusM: s.radiusM,
  })),
);

function formatDistance(distanceM: number): string {
  if (distanceM < 1000) return `${Math.round(distanceM)} m`;
  return `${(distanceM / 1000).toFixed(1)} km`;
}

function applySpaces(next: NearbySpacePinDto[]) {
  spaces.value = next;
  if (next.length > 0 && !next.some((s) => s.id === selectedSpaceId.value)) {
    selectedSpaceId.value = next[0]!.id;
  } else if (next.length === 0) {
    selectedSpaceId.value = null;
  }
}

async function fetchNearby(
  coords: { lat: number; lng: number },
  options?: { force?: boolean },
) {
  const cacheKey = `${NEARBY_SPACES_CACHE_PREFIX}${coords.lat.toFixed(3)},${coords.lng.toFixed(3)}:${radiusKm.value}`;
  const cached = readViewCache<NearbySpacePinDto[]>(cacheKey, TTL_SPACES_NEARBY_MAP_MS);
  if (cached) {
    applySpaces(cached.data);
    loadError.value = null;
    if (!options?.force && cached.fresh) {
      return;
    }
  }

  const seq = ++requestSeq;
  loading.value = true;
  loadError.value = null;
  try {
    const fetchFn = () =>
      apiClient.radar.nearby({
        lat: coords.lat,
        lng: coords.lng,
        radiusKm: radiusKm.value,
      });
    const res = options?.force ? await fetchFn() : await dedupeInflight(cacheKey, fetchFn);
    if (seq !== requestSeq) return;
    applySpaces(res.spaces);
    writeViewCache(cacheKey, res.spaces);
  } catch (e) {
    if (seq !== requestSeq) return;
    if (spaces.value.length === 0) {
      loadError.value = sanitizeErrorMessage(e, "Could not load nearby Spaces right now.");
    }
  } finally {
    if (seq === requestSeq) {
      loading.value = false;
    }
  }
}

async function detectAndLoad(forceFresh = false) {
  const next = forceFresh ? await detectGps({ forceFresh: true }) : await ensureLocation();
  if (!next) {
    if (geoError.value) toast.error(geoError.value);
    return;
  }
  await fetchNearby({ lat: next.lat, lng: next.lng }, { force: forceFresh });
}

function handlePickMapSpot(picked: { lat: number; lng: number }) {
  const sameCoords =
    userCoords.value?.lat === picked.lat && userCoords.value?.lng === picked.lng;
  setManualLocation({
    lat: picked.lat,
    lng: picked.lng,
    source: "map_pin",
  });
  pinMode.value = false;
  toast.success("Pinned search area on map.");
  if (sameCoords) {
    void fetchNearby({ lat: picked.lat, lng: picked.lng }, { force: true });
  }
}

watch(
  () => [userCoords.value?.lat, userCoords.value?.lng] as const,
  ([lat, lng], [prevLat, prevLng]) => {
    if (
      prevLat !== undefined &&
      prevLng !== undefined &&
      typeof lat === "number" &&
      typeof lng === "number" &&
      (lat !== prevLat || lng !== prevLng)
    ) {
      void fetchNearby({ lat, lng });
    }
  },
);

function handleRadiusChange(nextKm: number) {
  radiusKm.value = nextKm;
  if (userCoords.value) {
    void fetchNearby(userCoords.value);
  }
}

onMounted(() => {
  void detectAndLoad();
});
</script>

<template>
  <div class="space-y-3.5">
    <div class="surface-card space-y-3 p-4">
      <div class="flex flex-wrap items-center justify-between gap-2">
        <div class="space-y-0.5">
          <h2 class="flex items-center gap-1.5 font-display text-sm font-bold text-foreground">
            <Compass class="size-4 text-primary" aria-hidden="true" />
            <span>Nearby Venue Spaces</span>
          </h2>
          <p class="text-[11px] text-muted-foreground">
            Shows live headcounts only — scan the venue&apos;s QR on-site to join &amp; see people.
          </p>
        </div>

        <div class="flex items-center gap-1.5">
          <button
            v-if="userCoords && viewMode === 'map'"
            type="button"
            :class="
              cn(
                'theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold',
                pinMode
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-secondary text-secondary-foreground',
              )
            "
            @click="pinMode = !pinMode"
          >
            <MapPin class="size-3.5" aria-hidden="true" />
            <span>{{ pinMode ? "Tap map…" : "Pin spot" }}</span>
          </button>

          <div class="inline-flex rounded-xl border border-border bg-secondary p-0.5 text-[11px]">
            <button
              type="button"
              :class="
                cn(
                  'inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-semibold',
                  viewMode === 'map'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="viewMode = 'map'"
            >
              <MapIcon class="size-3.5" aria-hidden="true" />
              <span>Map</span>
            </button>
            <button
              type="button"
              :class="
                cn(
                  'inline-flex min-h-8 items-center gap-1 rounded-lg px-2.5 font-semibold',
                  viewMode === 'list'
                    ? 'bg-background text-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="viewMode = 'list'"
            >
              <List class="size-3.5" aria-hidden="true" />
              <span>List</span>
            </button>
          </div>

          <button
            type="button"
            :disabled="loading || geoStatus === 'locating'"
            aria-label="Refresh nearby map"
            class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-60"
            @click="userCoords ? void fetchNearby(userCoords, { force: true }) : void detectAndLoad(true)"
          >
            <RefreshCw :class="cn('size-3.5', loading && 'animate-spin')" aria-hidden="true" />
          </button>
        </div>
      </div>

      <LocationContextBar
        allow-map-pin-hint
        compact
        empty-prompt="Detect GPS or search an address to see nearby venue Spaces."
      />

      <div class="flex flex-wrap items-center gap-1.5">
        <span class="text-[11px] font-medium text-muted-foreground">Radius:</span>
        <button
          v-for="r in [2, 5, 10, 25, 50]"
          :key="r"
          type="button"
          :class="
            cn(
              'min-h-7 rounded-lg border px-2.5 text-[11px] font-semibold tabular-nums',
              radiusKm === r
                ? 'border-primary bg-primary/15 text-primary'
                : 'border-border bg-background text-muted-foreground hover:text-foreground',
            )
          "
          @click="handleRadiusChange(r)"
        >
          {{ r }} km
        </button>
      </div>
    </div>

    <div
      v-if="!userCoords"
      class="surface-card space-y-3 p-6 text-center"
    >
      <div class="mx-auto grid size-11 place-items-center rounded-2xl bg-primary/15 text-primary">
        <MapPin class="size-5" aria-hidden="true" />
      </div>
      <div class="space-y-1">
        <p class="font-display text-base font-bold">Locate nearby venues</p>
        <p class="mx-auto max-w-xs text-xs text-muted-foreground">
          Share your GPS once to see nearby DropNote venues and live attendee counts on the map.
        </p>
      </div>
      <button
        type="button"
        :disabled="geoStatus === 'locating'"
        class="theme-motion inline-flex min-h-11 items-center gap-2 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
        @click="void detectAndLoad(true)"
      >
        <Loader2 v-if="geoStatus === 'locating'" class="size-4 animate-spin" aria-hidden="true" />
        <LocateFixed v-else class="size-4" aria-hidden="true" />
        <span>{{ geoStatus === "locating" ? "Detecting GPS…" : "Detect My Location" }}</span>
      </button>
    </div>

    <template v-else>
      <div v-if="loadError" class="surface-card p-4 text-xs text-destructive">
        {{ loadError }}
      </div>

      <template v-if="viewMode === 'map'">
        <ClientOnly>
          <LeafletMapCanvas
            :center="mapCenter"
            :zoom="radiusKm >= 25 ? 11 : radiusKm >= 10 ? 12 : radiusKm <= 2 ? 15 : 14"
            :markers="mapMarkers"
            :user-location="userCoords"
            :interactive-pin="pinMode"
            :selected-id="selectedSpace?.id ?? null"
            @select-marker="selectedSpaceId = $event"
            @pick-location="handlePickMapSpot"
          />
        </ClientOnly>

        <div
          v-if="!loading && !loadError && spaces.length === 0"
          class="surface-card p-5 text-center text-xs text-muted-foreground"
        >
          No discoverable DropNote venue Spaces found within {{ radiusKm }} km — widen the radius,
          search an address, or tap <strong class="text-foreground">Pin spot</strong>.
        </div>

        <div
          v-if="selectedSpace"
          class="surface-card space-y-2.5 p-4"
        >
          <div class="flex items-start justify-between gap-3">
            <div class="flex min-w-0 items-start gap-2.5">
              <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
                <PoolCategoryIcon kind="space" :category="(selectedSpace.category as PoolCategory)" />
              </span>
              <div class="min-w-0">
                <div class="flex flex-wrap items-center gap-1.5">
                  <h3 class="truncate font-display text-sm font-bold text-foreground">
                    {{ selectedSpace.name }}
                  </h3>
                  <span
                    v-if="selectedSpace.verifiedVenue"
                    class="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400"
                  >
                    <ShieldCheck class="size-2.5" aria-hidden="true" />
                    Verified
                  </span>
                </div>
                <p class="text-[11px] text-muted-foreground">
                  {{ POOL_CATEGORY_LABELS[selectedSpace.category as PoolCategory] ?? "Venue Space" }} ·
                  {{ formatDistance(selectedSpace.distanceM) }} away
                </p>
              </div>
            </div>

            <span class="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              <Users class="size-3.5" aria-hidden="true" />
              {{ selectedSpace.liveVisitors }} live
            </span>
          </div>

          <p class="text-xs text-muted-foreground">{{ selectedSpace.blurb }}</p>

          <div class="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-2.5 text-[11px]">
            <span class="inline-flex items-center gap-1.5 font-medium text-foreground">
              <QrCode class="size-3.5 text-primary" aria-hidden="true" />
              Scan this venue&apos;s QR poster on-site to check in
            </span>
            <span
              v-if="selectedSpace.hasOffers"
              class="inline-flex items-center gap-1 font-semibold text-primary"
            >
              <TicketPercent class="size-3.5" aria-hidden="true" />
              Venue perks active
            </span>
          </div>
        </div>
      </template>

      <div v-else class="space-y-2.5">
        <div
          v-if="!loading && spaces.length === 0"
          class="surface-card p-6 text-center text-xs text-muted-foreground"
        >
          No discoverable DropNote venue Spaces found within {{ radiusKm }} km right now.
        </div>
        <article
          v-for="sp in spaces"
          :key="sp.id"
          class="surface-card flex items-start justify-between gap-3 p-4"
        >
          <div class="flex min-w-0 items-start gap-3">
            <span class="grid size-10 shrink-0 place-items-center rounded-xl bg-primary/15 text-primary">
              <PoolCategoryIcon kind="space" :category="(sp.category as PoolCategory)" />
            </span>
            <div class="min-w-0 space-y-1">
              <div class="flex flex-wrap items-center gap-1.5">
                <h3 class="truncate font-display text-sm font-bold text-foreground">{{ sp.name }}</h3>
                <span
                  v-if="sp.verifiedVenue"
                  class="inline-flex items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-600 dark:text-emerald-400"
                >
                  <ShieldCheck class="size-2.5" aria-hidden="true" />
                  Verified
                </span>
              </div>
              <p class="text-xs text-muted-foreground">
                {{ formatDistance(sp.distanceM) }} away · {{ sp.radiusM }}m check-in zone
              </p>
              <p class="text-[11px] text-muted-foreground">{{ sp.blurb }}</p>
            </div>
          </div>
          <div class="shrink-0 text-right">
            <span class="inline-flex items-center gap-1 rounded-xl bg-emerald-500/15 px-2.5 py-1 text-xs font-bold text-emerald-600 dark:text-emerald-400 tabular-nums">
              <Users class="size-3.5" aria-hidden="true" />
              {{ sp.liveVisitors }}
            </span>
            <p v-if="sp.hasOffers" class="mt-1 text-[10px] font-semibold text-primary">
              Perks active
            </p>
          </div>
        </article>
      </div>
    </template>
  </div>
</template>
