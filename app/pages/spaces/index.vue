<script setup lang="ts">
import { onMounted, ref, watch } from "vue";
import { Compass, Layers, Loader2, RefreshCw, Store } from "lucide-vue-next";
import AppShell from "~/components/matchbox/AppShell.vue";
import FeatureUnavailableCard from "~/components/matchbox/FeatureUnavailableCard.vue";
import NearbySpacesMap from "~/components/matchbox/NearbySpacesMap.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarOptInCard from "~/components/matchbox/RadarOptInCard.vue";
import RadarSpacesHeaderTabs from "~/components/matchbox/RadarSpacesHeaderTabs.vue";
import SpacesManager from "~/components/matchbox/SpacesManager.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import type { MatchPool } from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Spaces — DropNote",
  description:
    "Browse the Nearby Spaces Headcount Map, manage checked-in Spaces, and check in on-site via QR + GPS on dropnote.ch.",
  ogTitle: "Spaces — DropNote",
  ogDescription: "Nearby Spaces Map and checked-in Space management on dropnote.ch.",
});

const route = useRoute();
const {
  authed,
  ready: authReady,
  canAccessRadarSpaces,
  canAccessHostMode,
  userRadarEnabled,
} = useAuthed();
const { syncPools } = useMatchbox();
const isOnline = useOnlineStatus();
const retrying = ref(false);
const refreshingSpaces = ref(false);
const spacesTab = ref<"mine" | "map">(route.query.view === "map" ? "map" : "mine");
const mapEverOpened = ref(spacesTab.value === "map");

watch(spacesTab, (tab) => {
  if (tab === "map") {
    mapEverOpened.value = true;
  }
});

async function handleRefreshSpaces() {
  if (refreshingSpaces.value) return;
  refreshingSpaces.value = true;
  try {
    await syncPools({ force: true });
  } finally {
    refreshingSpaces.value = false;
  }
}

onMounted(() => {
  if (authed.value && canAccessRadarSpaces.value && userRadarEnabled.value) {
    void syncPools();
  }
});

async function retryConnection() {
  if (retrying.value) return;
  retrying.value = true;
  try {
    await checkConnection();
  } finally {
    retrying.value = false;
  }
}

watch(
  () => route.query.mode,
  (mode) => {
    if (mode === "host") {
      void navigateTo("/host", { replace: true });
    } else if (mode === "create") {
      void navigateTo("/spaces/create", { replace: true });
    }
  },
  { immediate: true },
);

function handleOpenRadar(pool?: MatchPool) {
  void navigateTo({
    path: "/radar",
    query: pool ? { space: pool.id } : undefined,
  });
}

function handleOpenFeed(pool: MatchPool) {
  if (pool.id === "open") return;
  void navigateTo({
    path: "/radar",
    query: { space: pool.id, tab: "feed" },
  });
}
</script>

<template>
  <AppShell title="Spaces" subtitle="Venue Spaces &amp; Nearby Map">
    <template v-if="authed && canAccessRadarSpaces && userRadarEnabled" #right>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="refreshingSpaces"
          aria-label="Refresh Spaces"
          class="theme-motion inline-flex min-h-9 items-center justify-center rounded-xl border border-border bg-secondary px-2.5 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80 disabled:opacity-60"
          @click="void handleRefreshSpaces()"
        >
          <RefreshCw :class="cn('size-3.5', refreshingSpaces && 'animate-spin')" aria-hidden="true" />
        </button>
        <NuxtLink
          v-if="canAccessHostMode"
          to="/host"
          class="theme-motion inline-flex min-h-9 items-center gap-1.5 whitespace-nowrap rounded-xl border border-border bg-secondary px-3 text-xs font-semibold text-secondary-foreground hover:bg-secondary/80"
        >
          <Store class="size-3.5 text-primary" aria-hidden="true" />
          <span>Host Mode</span>
        </NuxtLink>
      </div>
    </template>

    <template v-if="authed && canAccessRadarSpaces && userRadarEnabled" #tabs>
      <RadarSpacesHeaderTabs active="spaces" />
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && !authReady"
      title="You are currently offline"
      description="Checking into Spaces and syncing live venue visibility require an internet connection."
      :retrying="retrying"
      @retry="retryConnection"
    />

    <div
      v-else-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <FeatureUnavailableCard
      v-else-if="!canAccessRadarSpaces"
      title="Spaces aren't in this release"
      description="Venue Spaces and Nearby Map are disabled for this release. You can still discover and drop location-bound AirNotes, DropCodes, and Quick QRs."
      next-path="/spaces"
    />

    <RadarOptInCard
      v-else-if="authed && !userRadarEnabled"
      title="Enable Radar to use Spaces"
      description="Radar & Spaces are off by default for your privacy. Turn on Radar to check into venue Spaces, manage visibility, and browse the Nearby Map."
    />

    <div v-else class="space-y-4">
      <div
        role="tablist"
        aria-label="Spaces view"
        class="inline-flex w-full rounded-xl border border-border bg-secondary p-1 text-xs"
      >
        <button
          type="button"
          role="tab"
          :aria-selected="spacesTab === 'mine'"
          :class="
            cn(
              'theme-motion inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
              spacesTab === 'mine'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="spacesTab = 'mine'"
        >
          <Layers class="size-3.5" aria-hidden="true" />
          <span>My Spaces</span>
        </button>
        <button
          type="button"
          role="tab"
          :aria-selected="spacesTab === 'map'"
          :class="
            cn(
              'theme-motion inline-flex min-h-10 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
              spacesTab === 'map'
                ? 'bg-background text-foreground shadow-sm'
                : 'text-muted-foreground hover:text-foreground',
            )
          "
          @click="spacesTab = 'map'"
        >
          <Compass class="size-3.5 text-primary" aria-hidden="true" />
          <span>Nearby Map</span>
        </button>
      </div>

      <NearbySpacesMap v-if="mapEverOpened" v-show="spacesTab === 'map'" />

      <div v-show="spacesTab === 'mine'" class="space-y-4">
        <OfflineFallbackCard
          v-if="!isOnline && (!authReady || !authed)"
          title="You are currently offline"
          description="Checking into Spaces and syncing live venue visibility require an internet connection."
          :retrying="retrying"
          @retry="retryConnection"
        />

        <div
          v-else-if="!authReady"
          class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
        >
          <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>Checking session…</span>
        </div>

        <RadarAuthGate
          v-else-if="!authed"
          title="Sign in to manage Spaces"
          description="Venue Spaces, printed QR check-ins, and Radar presence on dropnote.ch require a signed-in account. Switch to Nearby Map above to preview live venue counts."
          next-path="/spaces"
        />

        <SpacesManager
          v-else
          @open-radar="handleOpenRadar"
          @open-feed="handleOpenFeed"
        />
      </div>
    </div>
  </AppShell>
</template>
