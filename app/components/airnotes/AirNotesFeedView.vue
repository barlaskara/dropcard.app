<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  Compass,
  Loader2,
  LocateFixed,
  MapPin,
  Navigation,
  Plus,
  RefreshCw,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AirNoteCard from "~/components/airnotes/AirNoteCard.vue";
import LocationContextBar from "~/components/location/LocationContextBar.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import { useAirNotes } from "~/features/airnotes/useAirNotes";
import { useUserLocation } from "~/features/location/useUserLocation";
import LeafletMapCanvas, { type MapMarkerItem } from "~/features/map/LeafletMapCanvas.vue";
import { useOnlineStatus } from "~/composables/useOnlineStatus";
import { cn } from "~~/shared/utils";

const props = withDefaults(
  defineProps<{
    fromRoute?: "radar" | "airnotes";
  }>(),
  {
    fromRoute: "airnotes",
  },
);

const route = useRoute();
const isOnline = useOnlineStatus();
const { setManualLocation } = useUserLocation();

const dropAirNotePath = computed(() => `/drop/airnote?from=${props.fromRoute}`);
const authToDropPath = computed(() => `/auth?next=${encodeURIComponent(dropAirNotePath.value)}`);

const {
  authed,
  geoStatus,
  userCoords,
  discoveryRadiusKm,
  visibilityFilter,
  sortMode,
  notes,
  myNotes,
  canModerate,
  unlockedCount,
  lockedCount,
  loading,
  loadingMine,
  loadError,
  commentsByNote,
  loadingCommentsByNote,
  liveWatchActive,
  detectLocationAndLoad,
  refreshNearby,
  refreshMyNotes,
  editNote,
  renewNote,
  deleteNote,
  voteNote,
  loadComments,
  addComment,
  editComment,
  moderateTarget,
  toggleLiveWatch,
} = useAirNotes();

const activeTab = ref<"nearby" | "mine">(route.query.tab === "mine" ? "mine" : "nearby");
const selectedNoteId = ref<string | null>(null);
const pinMode = ref(false);

const mapCenter = computed(() => {
  const selected = notes.value.find((n) => n.id === selectedNoteId.value);
  if (selected) return { lat: selected.lat, lng: selected.lng };
  if (userCoords.value) return userCoords.value;
  return { lat: 47.3769, lng: 8.5417 };
});

const mapMarkers = computed<MapMarkerItem[]>(() =>
  notes.value.map((n) => ({
    id: n.id,
    label: n.placeLabel || (n.unlocked ? n.authorDisplayHint || "AirNote" : "AirNote"),
    badgeText: n.unlocked
      ? `${n.score >= 0 ? `+${n.score}` : n.score} · Open`
      : n.distanceM !== null
        ? `${n.distanceM}m`
        : "Locked",
    tone: n.isMine ? "mine" : n.unlocked ? "unlocked" : "locked",
    lat: n.lat,
    lng: n.lng,
    radiusM: n.radiusM,
  })),
);

const hasCachedForActiveTab = computed(() =>
  activeTab.value === "mine" ? myNotes.value.length > 0 : notes.value.length > 0,
);

function handleSelectTab(tab: "nearby" | "mine") {
  activeTab.value = tab;
  if (tab === "mine") {
    void refreshMyNotes();
  }
}

function handleRadiusChange(km: number) {
  discoveryRadiusKm.value = km;
  void refreshNearby();
}

function handleFilterChange(filter: "all" | "public" | "friends" | "mine") {
  visibilityFilter.value = filter;
  void refreshNearby();
}

function handleSortChange(sort: "nearest" | "recent" | "top") {
  sortMode.value = sort;
  void refreshNearby();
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
    void refreshNearby({ lat: picked.lat, lng: picked.lng, accuracyM: null }, { force: true });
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
      void refreshNearby({ lat, lng, accuracyM: userCoords.value?.accuracyM ?? null });
    }
  },
);

watch(
  () => route.query.tab,
  (tab) => {
    if (tab === "mine" && authed.value) {
      activeTab.value = "mine";
      void refreshMyNotes();
    } else if (tab === "nearby") {
      activeTab.value = "nearby";
    }
  },
);

onMounted(async () => {
  if (route.query.compose === "1") {
    await navigateTo(dropAirNotePath.value, { replace: true });
    return;
  }
  void detectLocationAndLoad();
  if (activeTab.value === "mine") {
    void refreshMyNotes();
  }
});
</script>

<template>
  <OfflineFallbackCard
    v-if="!isOnline && !hasCachedForActiveTab"
    title="You are currently offline"
    description="AirNotes require a connection to unlock nearby location-bound messages."
    :retrying="loading || loadingMine"
    @retry="activeTab === 'mine' ? void refreshMyNotes({ force: true }) : void detectLocationAndLoad()"
  />

  <div v-else class="space-y-4">
    <div
      v-if="!isOnline && hasCachedForActiveTab"
      class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs"
    >
      <p class="text-foreground">
        You are offline — showing cached AirNotes. Reconnect to unlock or refresh.
      </p>
      <button
        type="button"
        class="theme-motion min-h-9 shrink-0 rounded-lg border border-border bg-background px-3 text-xs font-semibold text-foreground"
        @click="activeTab === 'mine' ? void refreshMyNotes({ force: true }) : void refreshNearby(undefined, { force: true })"
      >
        Retry
      </button>
    </div>
    <!-- Top Mode Switcher (Nearby vs My AirNotes) -->
    <div
      v-if="authed"
      role="tablist"
      aria-label="AirNotes views"
      class="inline-flex w-full rounded-xl border border-border bg-secondary p-1 text-xs"
    >
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'nearby'"
        :class="
          cn(
            'theme-motion inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
            activeTab === 'nearby'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="handleSelectTab('nearby')"
      >
        <Compass class="size-3.5 text-primary" aria-hidden="true" />
        <span>Nearby Map &amp; Notes</span>
      </button>
      <button
        type="button"
        role="tab"
        :aria-selected="activeTab === 'mine'"
        :class="
          cn(
            'theme-motion inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
            activeTab === 'mine'
              ? 'bg-background text-foreground shadow-sm'
              : 'text-muted-foreground hover:text-foreground',
          )
        "
        @click="handleSelectTab('mine')"
      >
        <MapPin class="size-3.5 text-primary" aria-hidden="true" />
        <span>My AirNotes</span>
      </button>
    </div>

    <!-- Nearby Tab -->
    <template v-if="activeTab === 'nearby'">
      <div class="surface-card space-y-3 p-4">
        <div class="flex flex-wrap items-center justify-between gap-2">
          <div class="space-y-0.5">
            <p class="text-xs font-bold text-foreground">
              {{
                userCoords
                  ? `${unlockedCount} unlocked · ${lockedCount} locked nearby`
                  : "Set your area via GPS, address search, or map pin"
              }}
            </p>
            <p class="text-[11px] text-muted-foreground">
              Locked notes stay hidden until your location enters their drop radius.
            </p>
          </div>

          <div class="flex items-center gap-1.5">
            <button
              v-if="userCoords"
              type="button"
              :class="
                cn(
                  'theme-motion inline-flex min-h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold',
                  pinMode
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-secondary text-secondary-foreground',
                )
              "
              @click="pinMode = !pinMode"
            >
              <MapPin class="size-3" aria-hidden="true" />
              <span>{{ pinMode ? "Tap map…" : "Pin spot" }}</span>
            </button>

            <button
              type="button"
              :class="
                cn(
                  'theme-motion inline-flex min-h-8 items-center gap-1 rounded-xl border px-2.5 text-[11px] font-semibold',
                  liveWatchActive
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                    : 'border-border bg-secondary text-secondary-foreground',
                )
              "
              @click="toggleLiveWatch"
            >
              <Navigation class="size-3" aria-hidden="true" />
              <span>{{ liveWatchActive ? "Watching GPS" : "Walk Watch" }}</span>
            </button>

            <button
              type="button"
              :disabled="loading || geoStatus === 'locating'"
              aria-label="Refresh AirNotes"
              class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-[11px] font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
              @click="userCoords ? void refreshNearby(undefined, { force: true }) : void detectLocationAndLoad(true)"
            >
              <RefreshCw :class="cn('size-3', loading && 'animate-spin')" aria-hidden="true" />
            </button>
          </div>
        </div>

        <LocationContextBar
          allow-map-pin-hint
          compact
          empty-prompt="Detect GPS or search an address to explore AirNotes nearby."
        />

        <ClientOnly>
          <LeafletMapCanvas
            v-if="userCoords"
            :center="mapCenter"
            :zoom="discoveryRadiusKm >= 25 ? 11 : discoveryRadiusKm >= 10 ? 12 : 14"
            :markers="mapMarkers"
            :user-location="userCoords"
            :interactive-pin="pinMode"
            :selected-id="selectedNoteId"
            height-class="h-64 sm:h-72"
            @select-marker="(id) => (selectedNoteId = id)"
            @pick-location="handlePickMapSpot"
          />
        </ClientOnly>

        <div
          v-if="!userCoords"
          class="flex flex-col items-center justify-center gap-2 rounded-2xl border border-dashed border-border bg-secondary/25 p-6 text-center"
        >
          <LocateFixed class="size-6 text-primary" aria-hidden="true" />
          <p class="text-xs font-semibold text-foreground">
            Detect GPS or search an address above to browse &amp; unlock AirNotes
          </p>
          <p v-if="loadError" class="text-[11px] text-destructive">{{ loadError }}</p>
          <button
            type="button"
            :disabled="geoStatus === 'locating'"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground shadow-soft disabled:opacity-50"
            @click="void detectLocationAndLoad(true)"
          >
            <Loader2 v-if="geoStatus === 'locating'" class="size-3.5 animate-spin" aria-hidden="true" />
            <LocateFixed v-else class="size-3.5" aria-hidden="true" />
            <span>{{ geoStatus === "locating" ? "Detecting GPS…" : "Use My Location" }}</span>
          </button>
        </div>

        <!-- Controls: Search Radius, Visibility Filter, Sort -->
        <div v-if="userCoords" class="flex flex-wrap items-center justify-between gap-2 pt-1 text-[11px]">
          <div class="flex flex-wrap items-center gap-1">
            <span class="mr-1 font-medium text-muted-foreground">Area:</span>
            <button
              v-for="km in [1, 5, 10, 25, 50]"
              :key="km"
              type="button"
              :class="
                cn(
                  'min-h-7 rounded-lg border px-2 font-semibold tabular-nums',
                  discoveryRadiusKm === km
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-secondary text-secondary-foreground',
                )
              "
              @click="handleRadiusChange(km)"
            >
              {{ km }} km
            </button>
          </div>

          <div class="flex flex-wrap items-center gap-1">
            <template v-if="authed">
              <button
                v-for="f in [
                  { id: 'all', label: 'All' },
                  { id: 'public', label: 'Public' },
                  { id: 'friends', label: 'Friends' },
                  { id: 'mine', label: 'Mine' },
                ] as const"
                :key="f.id"
                type="button"
                :class="
                  cn(
                    'min-h-7 rounded-lg border px-2 font-semibold',
                    visibilityFilter === f.id
                      ? 'border-primary bg-primary/15 text-primary'
                      : 'border-border bg-secondary text-secondary-foreground',
                  )
                "
                @click="handleFilterChange(f.id)"
              >
                {{ f.label }}
              </button>
            </template>

            <button
              v-for="s in [
                { id: 'nearest', label: 'Nearest' },
                { id: 'recent', label: 'New' },
                { id: 'top', label: 'Top' },
              ] as const"
              :key="s.id"
              type="button"
              :class="
                cn(
                  'min-h-7 rounded-lg border px-2 font-semibold',
                  sortMode === s.id
                    ? 'border-foreground/40 bg-background text-foreground'
                    : 'border-border bg-secondary/50 text-muted-foreground',
                )
              "
              @click="handleSortChange(s.id)"
            >
              {{ s.label }}
            </button>
          </div>
        </div>
      </div>

      <div v-if="loading && notes.length === 0" class="surface-card flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>Scanning nearby AirNotes…</span>
      </div>

      <div
        v-else-if="loadError"
        role="alert"
        class="surface-card space-y-2 border-destructive/35 bg-destructive/5 p-6 text-center"
      >
        <p class="text-sm font-bold text-destructive">Could not load AirNotes</p>
        <p class="text-xs text-muted-foreground">{{ loadError }}</p>
        <div class="pt-1">
          <button
            type="button"
            class="theme-motion inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
            @click="void refreshNearby()"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </div>

      <div
        v-else-if="userCoords && notes.length === 0"
        class="surface-card space-y-2 p-6 text-center"
      >
        <p class="text-sm font-bold text-foreground">No AirNotes nearby yet</p>
        <p class="text-xs text-muted-foreground">
          Be the first to drop a proximity-locked note around here.
        </p>
        <div class="pt-1">
          <NuxtLink
            v-if="!authed"
            :to="authToDropPath"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
          >
            Sign in to drop the first note
          </NuxtLink>
          <NuxtLink
            v-else
            :to="dropAirNotePath"
            class="theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
          >
            <Plus class="size-3.5" aria-hidden="true" />
            <span>Drop AirNote Here</span>
          </NuxtLink>
        </div>
      </div>

      <div v-else class="space-y-3">
        <AirNoteCard
          v-for="note in notes"
          :key="note.id"
          :note="note"
          :authed="authed"
          :can-moderate="canModerate"
          :selected="selectedNoteId === note.id"
          :comments="commentsByNote[note.id] ?? []"
          :loading-comments="Boolean(loadingCommentsByNote[note.id])"
          @select="(id) => (selectedNoteId = id)"
          @vote="(id, val) => void voteNote(id, val)"
          @edit-note="
            (payload, done) => {
              void editNote(payload).then(done);
            }
          "
          @load-comments="(id) => void loadComments(id)"
          @add-comment="
            (id, body, done) => {
              void addComment(id, body).then(done);
            }
          "
          @edit-comment="
            (id, commentId, body, done) => {
              void editComment(id, commentId, body).then(done);
            }
          "
          @renew="(id, days) => void renewNote(id, days)"
          @delete-note="(id) => void deleteNote(id)"
          @moderate="(action, targetId) => void moderateTarget(action, targetId)"
        />
      </div>
    </template>

    <!-- My AirNotes Tab -->
    <template v-else>
      <div class="flex items-center justify-between gap-2 px-0.5">
        <p class="text-xs font-semibold text-muted-foreground tabular-nums">
          Your AirNotes ({{ myNotes.length }})
        </p>
        <button
          type="button"
          :disabled="loadingMine"
          aria-label="Refresh My AirNotes"
          class="theme-motion inline-flex min-h-8 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-[11px] font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-50"
          @click="void refreshMyNotes({ force: true })"
        >
          <RefreshCw :class="cn('size-3', loadingMine && 'animate-spin')" aria-hidden="true" />
        </button>
      </div>

      <div v-if="loadingMine && myNotes.length === 0" class="surface-card flex items-center justify-center gap-2 p-8 text-xs text-muted-foreground">
        <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
        <span>Loading your AirNotes…</span>
      </div>

      <div v-else-if="myNotes.length === 0" class="surface-card space-y-2 p-6 text-center">
        <p class="text-sm font-bold text-foreground">You haven&apos;t dropped any AirNotes yet</p>
        <p class="text-xs text-muted-foreground">
          Dropped AirNotes stay live at that spot up to 90 days and can be renewed here before expiry.
        </p>
        <NuxtLink
          :to="dropAirNotePath"
          class="theme-motion mt-2 inline-flex min-h-10 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-bold text-primary-foreground"
        >
          <Plus class="size-3.5" aria-hidden="true" />
          <span>Drop Your First AirNote</span>
        </NuxtLink>
      </div>

      <div v-else class="space-y-3">
        <AirNoteCard
          v-for="note in myNotes"
          :key="note.id"
          :note="note"
          :authed="authed"
          :can-moderate="canModerate"
          :is-my-manage-view="true"
          :comments="[]"
          @edit-note="
            (payload, done) => {
              void editNote(payload).then(done);
            }
          "
          @renew="(id, days) => void renewNote(id, days)"
          @delete-note="(id) => void deleteNote(id)"
        />
      </div>
    </template>
  </div>
</template>
