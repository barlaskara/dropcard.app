<script setup lang="ts">
import { computed, ref } from "vue";
import {
  AlertCircle,
  EyeOff,
  LayoutGrid,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  MapPinOff,
  MessageSquare,
  Power,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  TicketPercent,
  Trash2,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarOptInCard from "~/components/matchbox/RadarOptInCard.vue";
import RadarCard from "~/components/matchbox/RadarCard.vue";
import RadarGridCard from "~/components/matchbox/RadarGridCard.vue";
import RadarFilterSheet from "~/components/matchbox/RadarFilterSheet.vue";
import RadarPresenceCard from "~/components/matchbox/RadarPresenceCard.vue";
import DirectMessageSheet from "~/components/matchbox/DirectMessageSheet.vue";
import PendingMatchCard from "~/components/matchbox/PendingMatchCard.vue";
import RadarSpacesHeaderTabs from "~/components/matchbox/RadarSpacesHeaderTabs.vue";
import SpaceFeedPanel from "~/components/matchbox/SpaceFeedPanel.vue";
import { setUserRadarEnabled } from "~/composables/useAuthed";
import { useRadarFeed } from "~/features/radar/useRadarFeed";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { cn } from "~~/shared/utils";

const route = useRoute();
const radarSubMode = ref<"people" | "feed">(
  route.query.tab === "feed" && route.query.space !== "open" ? "feed" : "people",
);

const {
  state,
  authed,
  authReady,
  userRadarEnabled,
  isOnline,
  geoStatus,
  activeSpaceIds,
  removedSpaces,
  dismissRemovedSpace,
  pendingMatches,
  selectedSpaceScope,
  manualView,
  index,
  peers,
  current,
  view,
  headerSubtitle,
  hasLoadedPeers,
  loadingPeers,
  radarError,
  needsLocation,
  openNeedsLocation,
  allPaused,
  pausedAwayShortIds,
  sendingWaveId,
  filterSheetOpen,
  dmTargetPeer,
  editingPresence,
  captionDraft,
  anonymityDraft,
  activeSpacePools,
  hasOpenActive,
  activeVenueOffers,
  currentLocation,
  currentRadiusKm,
  currentFilters,
  activeFilterCount,
  myAvatarUrl,
  syncPools,
  refreshRadar,
  handleRetryRadar,
  handleDetectGps,
  handleApplyFilters,
  handleSavePresence,
  handleWave,
  handleDmSent,
  handlePassCurrent,
} = useRadarFeed();

const activeVenueSpacePools = computed(() =>
  activeSpacePools.value.filter((p) => p.id !== "open"),
);

const activeFeedSpace = computed(() => {
  if (selectedSpaceScope.value === "open") return null;
  if (selectedSpaceScope.value !== "all") {
    return activeVenueSpacePools.value.find((p) => p.id === selectedSpaceScope.value) ?? null;
  }
  return activeVenueSpacePools.value[0] ?? null;
});

const canShowSpaceFeed = computed(() => activeFeedSpace.value !== null);
const effectiveSubMode = computed<"people" | "feed">(() =>
  canShowSpaceFeed.value ? radarSubMode.value : "people",
);

const spaceFeedRef = ref<InstanceType<typeof SpaceFeedPanel> | null>(null);
const syncing = ref(false);
const disablingRadar = ref(false);

async function handleDisableRadar() {
  if (disablingRadar.value) return;
  if (!isOnline.value) {
    toast.error("You are currently offline. Connect to turn off Radar.");
    return;
  }
  disablingRadar.value = true;
  try {
    await setUserRadarEnabled(false);
    toast("Radar turned off — you are hidden from nearby discovery.");
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not turn off Radar right now."));
  } finally {
    disablingRadar.value = false;
  }
}

async function handleManualSync() {
  if (syncing.value) return;
  syncing.value = true;
  try {
    await Promise.all([
      refreshRadar({ force: true, forceCheckin: true }),
      syncPools({ force: true }),
      ...(effectiveSubMode.value === "feed" ? [spaceFeedRef.value?.refresh()] : []),
    ]);
  } finally {
    syncing.value = false;
  }
}
</script>

<template>
  <AppShell
    title="Radar"
    :subtitle="authed && !userRadarEnabled ? 'Radar is turned off' : headerSubtitle"
  >
    <template v-if="authed && userRadarEnabled" #right>
      <div class="flex items-center gap-1.5">
        <button
          type="button"
          :disabled="syncing"
          aria-label="Refresh Radar"
          class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80 disabled:opacity-60"
          @click="void handleManualSync()"
        >
          <RefreshCw :class="cn('size-3.5', (loadingPeers || syncing) && 'animate-spin')" aria-hidden="true" />
          <span class="hidden sm:inline">Sync</span>
        </button>
        <button
          type="button"
          :disabled="disablingRadar || !isOnline"
          aria-label="Turn off Radar"
          title="Turn off Radar"
          class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-muted-foreground hover:border-destructive/40 hover:text-destructive disabled:opacity-60"
          @click="void handleDisableRadar()"
        >
          <Loader2 v-if="disablingRadar" class="size-3.5 animate-spin" aria-hidden="true" />
          <Power v-else class="size-3.5" aria-hidden="true" />
          <span class="hidden sm:inline">Turn off</span>
        </button>
      </div>
    </template>

    <template v-if="authed && userRadarEnabled" #tabs>
      <RadarSpacesHeaderTabs active="radar" :radar-count="peers.length" />
    </template>

    <OfflineFallbackCard
      v-if="!isOnline && (!authReady || !authed)"
      title="You are currently offline"
      description="Live Radar discovery and nearby check-ins require an internet connection."
      :retrying="loadingPeers"
      @retry="handleRetryRadar"
    />

    <div
      v-else-if="!authReady"
      class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
    >
      <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
      <span>Checking session…</span>
    </div>

    <RadarAuthGate v-else-if="!authed" next-path="/radar" />

    <RadarOptInCard v-else-if="!userRadarEnabled" />

    <div v-else class="space-y-4">
      <div
        v-if="!isOnline && peers.length > 0"
        class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs"
      >
        <p class="text-foreground">
          You are offline — showing previously loaded visitors. Reconnect to send Waves or refresh.
        </p>
        <button
          type="button"
          class="theme-motion min-h-11 shrink-0 rounded-lg border border-border bg-background px-3.5 text-xs font-semibold text-foreground"
          @click="void handleRetryRadar()"
        >
          Retry
        </button>
      </div>

      <div class="space-y-4">
        <div
          v-for="item in removedSpaces"
          :key="item.id"
          class="surface-card flex items-start gap-3 border-amber-500/35 bg-amber-500/5 p-3.5"
        >
          <AlertCircle class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <div class="min-w-0 flex-1">
            <p class="text-xs font-semibold text-foreground">
              {{ item.name }} was closed by the host
            </p>
            <p class="mt-0.5 text-[11px] leading-relaxed text-muted-foreground">
              You were automatically checked out of this space.
            </p>
          </div>
          <button
            type="button"
            class="theme-motion inline-flex min-h-9 shrink-0 items-center gap-1 rounded-xl border border-border bg-background px-2.5 text-xs font-semibold text-foreground hover:border-destructive/40 hover:text-destructive"
            @click="dismissRemovedSpace(item.id)"
          >
            <Trash2 class="size-3.5" aria-hidden="true" />
            <span>Remove</span>
          </button>
        </div>

        <div
          v-if="pausedAwayShortIds.length > 0"
          class="surface-card flex items-start gap-2.5 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs text-foreground"
        >
          <MapPinOff class="mt-0.5 size-4 shrink-0 text-amber-500" aria-hidden="true" />
          <p>
            Presence paused in {{ pausedAwayShortIds.join(", ") }} because you stepped outside the venue&apos;s radius. Move back inside to resume automatically.
          </p>
        </div>

        <div
          v-if="canShowSpaceFeed"
          class="inline-flex w-full rounded-xl border border-border bg-secondary p-1 text-xs"
        >
          <button
            type="button"
            :class="
              cn(
                'theme-motion inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
                effectiveSubMode === 'people'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )
            "
            @click="radarSubMode = 'people'"
          >
            <Users class="size-3.5 text-primary" aria-hidden="true" />
            <span>People ({{ peers.length }})</span>
          </button>
          <button
            type="button"
            :class="
              cn(
                'theme-motion inline-flex min-h-9 flex-1 items-center justify-center gap-1.5 rounded-lg font-semibold',
                effectiveSubMode === 'feed'
                  ? 'bg-background text-foreground shadow-sm'
                  : 'text-muted-foreground hover:text-foreground',
              )
            "
            @click="radarSubMode = 'feed'"
          >
            <MessageSquare class="size-3.5 text-primary" aria-hidden="true" />
            <span>Space Feed</span>
          </button>
        </div>

        <div
          v-if="effectiveSubMode === 'feed' && activeFeedSpace"
          class="space-y-3"
        >
          <div
            v-if="activeVenueSpacePools.length > 1"
            class="flex items-center gap-1.5 overflow-x-auto pb-0.5"
            role="group"
            aria-label="Choose venue Space feed"
          >
            <button
              v-for="sp in activeVenueSpacePools"
              :key="sp.id"
              type="button"
              :class="
                cn(
                  'theme-motion shrink-0 min-h-9 rounded-xl border px-3 text-xs font-semibold',
                  activeFeedSpace.id === sp.id
                    ? 'border-primary bg-primary/15 text-primary'
                    : 'border-border bg-card text-muted-foreground hover:text-foreground',
                )
              "
              @click="selectedSpaceScope = sp.id"
            >
              {{ sp.name }}
            </button>
          </div>

          <SpaceFeedPanel
            ref="spaceFeedRef"
            :short-id="activeFeedSpace.id"
            :space-name="activeFeedSpace.name"
          />
        </div>

        <template v-else>
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-card px-3.5 text-xs font-semibold text-foreground hover:bg-secondary"
            @click="filterSheetOpen = true"
          >
            <SlidersHorizontal class="size-3.5 text-primary" aria-hidden="true" />
            <span>Location &amp; Filters</span>
            <span
              v-if="hasOpenActive && currentLocation"
              class="font-mono text-[11px] text-muted-foreground tabular-nums"
            >
              · {{ currentRadiusKm }} km
            </span>
            <span
              v-if="activeFilterCount > 0"
              class="font-mono text-[11px] font-bold text-primary tabular-nums"
            >
              ({{ activeFilterCount }})
            </span>
          </button>

          <div
            role="group"
            aria-label="Radar view"
            class="ml-auto inline-flex rounded-xl border border-border bg-secondary p-0.5"
          >
            <button
              v-for="v in (['swipe', 'grid'] as const)"
              :key="v"
              type="button"
              :aria-pressed="view === v"
              :class="
                cn(
                  'theme-motion inline-flex min-h-10 items-center gap-1.5 rounded-lg px-3 text-xs font-medium',
                  view === v
                    ? 'bg-primary font-bold text-primary-foreground shadow-sm'
                    : 'text-muted-foreground hover:text-foreground',
                )
              "
              @click="manualView = v"
            >
              <Layers v-if="v === 'swipe'" class="size-3.5" aria-hidden="true" />
              <LayoutGrid v-else class="size-3.5" aria-hidden="true" />
              <span>{{ v === "swipe" ? "Swipe" : "Grid" }}</span>
            </button>
          </div>
        </div>

        <div
          v-if="activeSpacePools.length > 1"
          class="flex items-center gap-1.5 overflow-x-auto pb-0.5"
          role="group"
          aria-label="Filter Radar by active space"
        >
          <button
            type="button"
            :class="
              cn(
                'theme-motion shrink-0 min-h-9 rounded-xl border px-3 text-xs font-semibold',
                selectedSpaceScope === 'all'
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )
            "
            @click="
              selectedSpaceScope = 'all';
              index = 0;
            "
          >
            All active ({{ activeSpacePools.length }})
          </button>
          <button
            v-for="sp in activeSpacePools"
            :key="sp.id"
            type="button"
            :class="
              cn(
                'theme-motion shrink-0 min-h-9 rounded-xl border px-3 text-xs font-semibold',
                selectedSpaceScope === sp.id
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-border bg-card text-muted-foreground hover:text-foreground',
              )
            "
            @click="
              selectedSpaceScope = sp.id;
              index = 0;
            "
          >
            {{ sp.name }}
          </button>
        </div>

        <RadarPresenceCard
          v-model:editing="editingPresence"
          v-model:caption-draft="captionDraft"
          v-model:anonymity-draft="anonymityDraft"
          :seed="state.identity?.avatarSeed || state.identity?.publicKeyHex || 'me-local'"
          :avatar-config="state.identity?.avatarConfig"
          :avatar-url="myAvatarUrl"
          :current-anonymity="state.presence.anonymity"
          :current-caption="state.presence.caption"
          @save="handleSavePresence"
        />

        <div
          v-for="sp in activeVenueOffers"
          :key="sp.id"
          class="flex items-center justify-between gap-3 rounded-xl border border-primary/30 bg-primary/10 px-3.5 py-2.5 text-xs"
        >
          <div class="flex min-w-0 items-center gap-2">
            <TicketPercent class="size-4 shrink-0 text-primary" aria-hidden="true" />
            <p class="truncate font-medium text-foreground">
              <span class="font-bold text-primary">{{ sp.offer!.discountLabel }}</span>
              at {{ sp.name }} · {{ sp.offer!.title }}
            </p>
          </div>
          <span class="shrink-0 font-mono text-[11px] font-bold text-primary">
            {{ sp.offer!.code }}
          </span>
        </div>

        <div v-if="pendingMatches.length > 0" class="space-y-2">
          <PendingMatchCard v-for="m in pendingMatches" :key="m.id" :match="m" />
        </div>

        <div
          v-if="openNeedsLocation && !needsLocation && !allPaused"
          class="surface-card flex flex-wrap items-center justify-between gap-3 border-primary/30 p-3.5 text-xs"
        >
          <div class="min-w-0 flex-1 space-y-0.5">
            <p class="font-semibold text-foreground">Detect GPS to also unlock Open Nearby</p>
            <p class="text-muted-foreground">
              Rounded to 2 decimals (~1.1 km) — we never store exact coordinates.
            </p>
          </div>
          <button
            type="button"
            :disabled="geoStatus === 'locating'"
            class="theme-motion inline-flex min-h-10 shrink-0 items-center gap-1.5 rounded-xl bg-primary px-3.5 text-xs font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
            @click="handleDetectGps"
          >
            <Loader2 v-if="geoStatus === 'locating'" class="size-3.5 animate-spin" aria-hidden="true" />
            <LocateFixed v-else class="size-3.5" aria-hidden="true" />
            <span>{{ geoStatus === "locating" ? "Detecting…" : "Detect GPS" }}</span>
          </button>
        </div>

        <section
          v-if="allPaused || activeSpaceIds.length === 0"
          class="surface-card space-y-3 p-8 text-center"
        >
          <div class="mx-auto grid size-12 place-items-center rounded-2xl bg-secondary text-muted-foreground">
            <EyeOff class="size-6" aria-hidden="true" />
          </div>
          <h2 class="font-display text-lg font-bold text-foreground">
            Your presence is paused in all spaces
          </h2>
          <p class="mx-auto max-w-sm text-sm text-muted-foreground">
            Visibility is symmetric — turn on presence in Open Nearby or a venue space on the
            <strong class="text-foreground">Spaces</strong> page to appear and browse nearby people.
          </p>
          <div class="pt-1">
            <NuxtLink
              to="/spaces"
              class="theme-motion inline-flex min-h-12 items-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft"
            >
              <Users class="size-4" aria-hidden="true" />
              <span>Manage Spaces</span>
            </NuxtLink>
          </div>
        </section>

        <section
          v-else-if="needsLocation && !loadingPeers"
          class="surface-card space-y-4 p-6 text-center"
        >
          <div class="mx-auto grid size-12 place-items-center rounded-2xl bg-primary/15 text-primary">
            <MapPin class="size-6" aria-hidden="true" />
          </div>
          <div class="space-y-1.5">
            <h2 class="font-display text-lg font-bold text-foreground">
              Detect GPS to unlock Open Nearby
            </h2>
            <p class="mx-auto max-w-sm text-sm text-muted-foreground">
              To prevent location spoofing, Open Nearby requires live device GPS detection before
              showing people within your distance radius.
            </p>
          </div>

          <div class="mx-auto flex max-w-md items-start gap-2 rounded-xl border border-border bg-surface-2/80 p-3 text-left text-xs leading-relaxed text-muted-foreground">
            <ShieldCheck class="mt-0.5 size-4 shrink-0 text-emerald-500" aria-hidden="true" />
            <p>
              <strong class="font-semibold text-foreground">We do NOT store precise GPS coordinates.</strong>
              Your location is rounded to 2 decimal places (approx. 1.1 km accuracy) to protect your
              exact home address. Or check into a hosted venue QR under
              <NuxtLink
                to="/spaces"
                class="font-semibold text-primary hover:underline"
              >
                Spaces
              </NuxtLink>
              without GPS.
            </p>
          </div>

          <div class="mx-auto flex max-w-xs flex-col gap-2">
            <button
              type="button"
              :disabled="geoStatus === 'locating'"
              class="theme-motion inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-primary px-5 text-sm font-semibold text-primary-foreground shadow-soft disabled:opacity-60"
              @click="handleDetectGps"
            >
              <Loader2 v-if="geoStatus === 'locating'" class="size-4 animate-spin" aria-hidden="true" />
              <LocateFixed v-else class="size-4" aria-hidden="true" />
              <span>{{ geoStatus === "locating" ? "Detecting GPS…" : "Detect My GPS" }}</span>
            </button>
          </div>
        </section>

        <OfflineFallbackCard
          v-else-if="!isOnline && peers.length === 0"
          title="You are currently offline"
          description="Live Radar discovery requires an internet connection. Your saved chats and scanner remain available below."
          :retrying="loadingPeers"
          @retry="handleRetryRadar"
        />

        <div
          v-else-if="loadingPeers && !hasLoadedPeers && peers.length === 0"
          class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
        >
          <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>Scanning active spaces…</span>
        </div>

        <div
          v-else-if="radarError && peers.length === 0"
          class="surface-card space-y-3 p-8 text-center"
        >
          <h2 class="font-display text-lg font-bold text-foreground">Radar couldn&apos;t sync</h2>
          <p class="mx-auto max-w-sm text-sm text-muted-foreground">{{ radarError }}</p>
          <button
            type="button"
            class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
            @click="void refreshRadar({ force: true, forceCheckin: true })"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>

        <div v-else-if="peers.length === 0" class="surface-card space-y-3 p-8 text-center">
          <h2 class="font-display text-lg font-bold text-foreground">
            No matching visitors live right now
          </h2>
          <p class="mx-auto max-w-sm text-sm text-muted-foreground">
            Try widening your Open Nearby distance up to 50 km, relaxing gender &amp; age filters, or
            checking into another space.
          </p>
          <div class="flex flex-wrap justify-center gap-2.5 pt-1">
            <button
              type="button"
              class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
              @click="filterSheetOpen = true"
            >
              <SlidersHorizontal class="size-3.5" aria-hidden="true" />
              <span>Location &amp; Filters</span>
            </button>
            <NuxtLink
              to="/spaces"
              class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-secondary px-4 text-xs font-semibold text-foreground hover:bg-secondary/80"
            >
              <Users class="size-3.5 text-primary" aria-hidden="true" />
              <span>Manage Spaces</span>
            </NuxtLink>
          </div>
        </div>

        <div v-if="view === 'swipe' && current" class="mx-auto max-w-md space-y-3">
          <RadarCard
            :key="current.id"
            :peer="current"
            :wave-sent="Boolean(current.alreadySentByMe)"
            :wave-busy="sendingWaveId === current.id"
            @wave="handleWave"
            @open-dm="dmTargetPeer = $event"
            @pass="handlePassCurrent"
          />
          <div class="flex items-center justify-between text-xs text-muted-foreground">
            <button
              type="button"
              :disabled="index === 0"
              class="theme-motion min-h-11 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
              @click="index = Math.max(0, index - 1)"
            >
              ← Previous
            </button>
            <span class="tabular-nums">
              {{ Math.min(index + 1, peers.length) }} of {{ peers.length }}
            </span>
            <button
              type="button"
              :disabled="index >= peers.length - 1"
              class="theme-motion min-h-11 rounded-xl px-3 hover:bg-secondary disabled:opacity-40"
              @click="index = Math.min(peers.length - 1, index + 1)"
            >
              Next →
            </button>
          </div>
        </div>

        <div
          v-if="view === 'grid' && peers.length > 0"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <RadarGridCard
            v-for="p in peers"
            :key="p.id"
            :peer="p"
            :wave-sent="Boolean(p.alreadySentByMe)"
            :wave-busy="sendingWaveId === p.id"
            @wave="handleWave"
            @open-dm="dmTargetPeer = $event"
          />
        </div>
        </template>
      </div>
    </div>

    <RadarFilterSheet
      :open="filterSheetOpen"
      :has-open-active="hasOpenActive"
      :location="currentLocation"
      :radius-km="currentRadiusKm"
      :filters="currentFilters"
      @close="filterSheetOpen = false"
      @apply="handleApplyFilters"
    />

    <DirectMessageSheet
      :open="Boolean(dmTargetPeer)"
      :peer="dmTargetPeer"
      :space-name="dmTargetPeer?.sharedSpaces?.[0]?.name || 'Radar'"
      @close="dmTargetPeer = null"
      @sent="handleDmSent"
    />
  </AppShell>
</template>
