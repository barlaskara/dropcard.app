<script setup lang="ts">
import { ref, computed, watch, onUnmounted } from "vue";
import {
  AlertCircle,
  Check,
  ChevronDown,
  ChevronUp,
  EyeOff,
  LayoutGrid,
  Layers,
  Loader2,
  LocateFixed,
  MapPin,
  RefreshCw,
  ShieldCheck,
  SlidersHorizontal,
  TicketPercent,
  Trash2,
  UserRoundPen,
  Users,
} from "lucide-vue-next";
import { toast } from "vue-sonner";
import AppShell from "~/components/matchbox/AppShell.vue";
import OfflineFallbackCard from "~/components/matchbox/OfflineFallbackCard.vue";
import RadarAuthGate from "~/components/matchbox/RadarAuthGate.vue";
import RadarCard, { type RadarPeerView } from "~/components/matchbox/RadarCard.vue";
import RadarGridCard from "~/components/matchbox/RadarGridCard.vue";
import RadarFilterSheet from "~/components/matchbox/RadarFilterSheet.vue";
import DirectMessageSheet from "~/components/matchbox/DirectMessageSheet.vue";
import PendingMatchCard from "~/components/matchbox/PendingMatchCard.vue";
import RadarSpacesHeaderTabs from "~/components/matchbox/RadarSpacesHeaderTabs.vue";
import CartoonAvatar from "~/components/matchbox/CartoonAvatar.vue";
import { getAnonToken } from "~/utils/anon";
import { apiGet, apiPost } from "~/utils/api";
import { isNetworkOfflineError, sanitizeErrorMessage } from "~/utils/sanitize-error";
import { playMatchSound } from "~~/shared/drawcode";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useGeolocation } from "~/composables/useGeolocation";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  roundCoarseCoord,
  type MatchPool,
  type RadarBalance,
  type RadarFilters,
  type RadarLocation,
  type RadarView,
} from "~~/shared/matchbox/types";
import { cn } from "~~/shared/utils";

useSeoMeta({
  title: "Radar — DropNote",
  description:
    "Discover live visitors across all your active Spaces with Swiss-grade privacy, coarse ~1.1 km GPS grid, gender & age filters, and blind mutual His on dropnote.ch.",
  ogTitle: "Radar — DropNote",
  ogDescription: "Multi-Space live Radar with symmetric visibility and Swiss-grade privacy.",
});

const CAPTION_IDEAS = ["Waiting for a friend.", "Reading / coffee break.", "Down to chat."];

const route = useRoute();
const { authed, ready: authReady } = useAuthed();
const { ready: deviceReady } = useDeviceIdentity();
const isOnline = useOnlineStatus();
const { requestLocation, status: geoStatus, error: geoError } = useGeolocation();
const {
  state,
  joinedSpaceIds,
  activeSpaceIds,
  removedSpaces,
  dismissRemovedSpace,
  markSpacesRemoved,
  markSpacesHostPaused,
  remotePhotoUrl,
  remoteAvatarMode,
  setRemoteBalance,
  setPresence,
  pendingMatches,
} = useMatchbox();

const selectedSpaceScope = ref<string>(
  typeof route.query.space === "string" && route.query.space.trim()
    ? route.query.space.trim()
    : "all",
);

watch(
  () => [route.query.tab, route.query.sub, route.query.space] as const,
  ([t, sub, space]) => {
    if (sub === "host") {
      void navigateTo("/host", { replace: true });
      return;
    }
    if (t === "spaces") {
      void navigateTo("/spaces", { replace: true });
      return;
    }
    if (typeof space === "string" && space.trim()) {
      selectedSpaceScope.value = space.trim();
    }
  },
  { immediate: true },
);

const manualView = ref<RadarView | null>(null);
const index = ref(0);
const livePeers = ref<RadarPeerView[]>([]);
const loadingPeers = ref(true);
const radarError = ref<string | null>(null);
const needsLocation = ref(false);
const openNeedsLocation = ref(false);
const allPaused = ref(false);
const passedIds = ref<Set<string>>(new Set());
const sendingHiId = ref<string | null>(null);

const filterSheetOpen = ref(false);
const dmTargetPeer = ref<RadarPeerView | null>(null);

const editingPresence = ref(false);
const captionDraft = ref(state.value.presence.caption);
const anonymityDraft = ref(state.value.presence.anonymity);
const anonymityPercent = computed({
  get: () => Math.round(anonymityDraft.value * 100),
  set: (v: number) => {
    anonymityDraft.value = v / 100;
  },
});

watch(
  () => [state.value.presence.caption, state.value.presence.anonymity] as const,
  ([cap, anon]) => {
    captionDraft.value = cap;
    anonymityDraft.value = anon;
  },
);

const activeSpacePools = computed(() => {
  const byId = new Map(state.value.pools.map((p) => [p.id, p]));
  return activeSpaceIds.value
    .map((id) => byId.get(id))
    .filter((p): p is MatchPool => p !== undefined && (p.id === "open" || p.active));
});

const hasOpenActive = computed(() => activeSpaceIds.value.includes("open"));

const activeVenueOffers = computed(() =>
  activeSpacePools.value.filter((p) => p.id !== "open" && p.offer?.active),
);

const currentLocation = computed<RadarLocation | null>(
  () => state.value.presence.location ?? null,
);
const currentRadiusKm = computed<number>(
  () => state.value.presence.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
);
const currentFilters = computed<RadarFilters>(() => ({
  genders: state.value.presence.filters?.genders ?? [],
  minAge: state.value.presence.filters?.minAge ?? DEFAULT_MIN_AGE,
  maxAge: state.value.presence.filters?.maxAge ?? DEFAULT_MAX_AGE,
}));

const activeFilterCount = computed(() => {
  let count = 0;
  if (currentFilters.value.genders.length > 0) count += 1;
  if (
    currentFilters.value.minAge > DEFAULT_MIN_AGE ||
    currentFilters.value.maxAge < DEFAULT_MAX_AGE
  ) {
    count += 1;
  }
  return count;
});

const myAvatarUrl = computed(() => {
  if (remoteAvatarMode.value === "photo") {
    return remotePhotoUrl.value || state.value.identity?.avatarDataUrl || undefined;
  }
  return undefined;
});

// Reset space scope if previously selected space was paused or checked out
watch(activeSpaceIds, (ids) => {
  if (selectedSpaceScope.value !== "all" && !ids.includes(selectedSpaceScope.value)) {
    selectedSpaceScope.value = "all";
  }
});

async function refreshRadar() {
  if (!isOnline.value) {
    loadingPeers.value = false;
    return;
  }
  if (!authed.value) {
    livePeers.value = [];
    loadingPeers.value = false;
    radarError.value = null;
    return;
  }
  const anonToken = getAnonToken() || undefined;
  const loc = currentLocation.value;
  const filters = currentFilters.value;
  const activeIds = activeSpaceIds.value;

  if (activeIds.length === 0) {
    livePeers.value = [];
    allPaused.value = true;
    needsLocation.value = false;
    openNeedsLocation.value = false;
    loadingPeers.value = false;
    radarError.value = null;
    return;
  }

  radarError.value = null;

  try {
    const checkinRes = await apiPost<{
      ok: boolean;
      balance?: RadarBalance;
      missingShortIds?: string[];
    }>("/api/spaces/checkin", {
      shortIds: activeIds,
      joinedSpaceIds: joinedSpaceIds.value,
      activeSpaceIds: activeIds,
      anonToken,
      caption: state.value.presence.caption,
      anonymity: state.value.presence.anonymity,
      avatarSeed: state.value.identity?.avatarSeed || state.value.identity?.publicKeyHex,
      avatarConfig: state.value.identity?.avatarConfig,
      displayHint: state.value.identity?.id,
      ...(loc
        ? {
            lat: roundCoarseCoord(loc.lat),
            lng: roundCoarseCoord(loc.lng),
            locationLabel: loc.label,
          }
        : {}),
      radiusKm: currentRadiusKm.value,
      filterGenders: filters.genders,
      filterMinAge: filters.minAge,
      filterMaxAge: filters.maxAge,
    });
    if (checkinRes?.balance) setRemoteBalance(checkinRes.balance);
    if (checkinRes?.missingShortIds?.length) {
      markSpacesRemoved(checkinRes.missingShortIds, true);
    }
  } catch {
    // keep reading peers even if heartbeat skipped
  }

  try {
    const res = await apiPost<{
      peers?: RadarPeerView[];
      balance?: RadarBalance;
      myLocation?: RadarLocation | null;
      radiusKm?: number;
      filters?: RadarFilters;
      needsLocation?: boolean;
      openNeedsLocation?: boolean;
      allPaused?: boolean;
      missingShortIds?: string[];
      pausedByHostShortIds?: string[];
    }>("/api/spaces/peers", {
      shortIds: activeSpaceIds.value,
      anonToken,
      ...(loc ? { lat: roundCoarseCoord(loc.lat), lng: roundCoarseCoord(loc.lng) } : {}),
      radiusKm: currentRadiusKm.value,
      filterGenders: filters.genders,
      filterMinAge: filters.minAge,
      filterMaxAge: filters.maxAge,
    });
    if (res?.balance) {
      setRemoteBalance(res.balance);
    }
    if (res?.missingShortIds?.length) {
      markSpacesRemoved(res.missingShortIds, true);
    }
    if (res?.pausedByHostShortIds?.length) {
      markSpacesHostPaused(res.pausedByHostShortIds);
    }
    if (res?.myLocation && !state.value.presence.location) {
      setPresence({
        location: {
          lat: roundCoarseCoord(res.myLocation.lat),
          lng: roundCoarseCoord(res.myLocation.lng),
          label: res.myLocation.label,
        },
      });
    }
    needsLocation.value = Boolean(res?.needsLocation);
    openNeedsLocation.value = Boolean(res?.openNeedsLocation);
    allPaused.value = Boolean(res?.allPaused);
    if (res?.peers) {
      livePeers.value = res.peers;
    }
  } catch (e) {
    if (!isNetworkOfflineError(e)) {
      radarError.value = sanitizeErrorMessage(e, "Could not load nearby visitors right now.");
    }
  } finally {
    loadingPeers.value = false;
  }
}

let pollTimer: ReturnType<typeof setInterval> | null = null;

async function handleRetryRadar() {
  loadingPeers.value = true;
  const ok = await checkConnection();
  if (!ok) {
    loadingPeers.value = false;
    toast.error("Still offline — check your mobile data or Wi-Fi.");
    return;
  }
  await refreshRadar();
}

watch(
  [authReady, authed, deviceReady, () => activeSpaceIds.value.join(",")],
  ([isAuthReady, isAuthed, isDeviceReady]) => {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
    if (!isAuthReady || !isAuthed) {
      livePeers.value = [];
      loadingPeers.value = false;
      return;
    }
    if (!isDeviceReady) return;
    loadingPeers.value = true;
    void refreshRadar();
    pollTimer = setInterval(() => {
      if (isOnline.value) void refreshRadar();
    }, 12_000);
  },
  { immediate: true },
);

watch(isOnline, (online, prev) => {
  if (online && prev === false && authReady.value && authed.value && deviceReady.value) {
    loadingPeers.value = true;
    void refreshRadar();
  }
});

onUnmounted(() => {
  if (pollTimer) clearInterval(pollTimer);
});

const peers = computed(() => {
  const blocked = new Set(state.value.blocked);
  const scope = selectedSpaceScope.value;
  return livePeers.value.filter((p) => {
    if (passedIds.value.has(p.id) || blocked.has(p.id)) return false;
    if (scope !== "all") {
      const sharedIds = (p.sharedSpaces ?? []).map((s) => s.id);
      if (sharedIds.length > 0 ? !sharedIds.includes(scope) : p.pool !== scope) {
        return false;
      }
    }
    return true;
  });
});

const recommended = computed<RadarView>(() => (peers.value.length >= 13 ? "swipe" : "grid"));
const view = computed<RadarView>(() => manualView.value ?? recommended.value);

const current = computed(
  () => peers.value[Math.min(index.value, Math.max(0, peers.value.length - 1))],
);

const headerSubtitle = computed(() => {
  if (!authed.value) return "Sign in required for nearby presence";
  if (activeSpaceIds.value.length === 0) return "Presence paused across all Spaces";
  const countText = `${peers.value.length} ${peers.value.length === 1 ? "person" : "people"} live`;
  if (hasOpenActive.value && currentLocation.value) {
    return `${countText} · ${currentLocation.value.label} (${currentRadiusKm.value} km)`;
  }
  return `${countText} · ${activeSpaceIds.value.length} active ${activeSpaceIds.value.length === 1 ? "Space" : "Spaces"}`;
});

async function handleDetectGps() {
  const coords = await requestLocation();
  if (!coords) {
    if (geoError.value) toast.error(geoError.value);
    return;
  }
  const coarseLat = roundCoarseCoord(coords.lat);
  const coarseLng = roundCoarseCoord(coords.lng);

  let label = "Current area";
  try {
    const rev = await apiGet<{ label: string | null }>("/api/location/reverse", {
      lat: coarseLat,
      lng: coarseLng,
    });
    if (rev?.label) label = rev.label;
  } catch {
    // keep fallback
  }
  setPresence({
    location: { lat: coarseLat, lng: coarseLng, label, detectedAt: Date.now() },
    radiusKm: currentRadiusKm.value,
    checkedInAt: Date.now(),
  });
  needsLocation.value = false;
  openNeedsLocation.value = false;
  toast.success(`GPS set to ${label} (~1.1 km grid)`);
  loadingPeers.value = true;
  setTimeout(() => void refreshRadar(), 150);
}

function handleApplyFilters(payload: {
  location: RadarLocation | null;
  radiusKm: number;
  filters: RadarFilters;
}) {
  setPresence({
    location: payload.location,
    radiusKm: payload.radiusKm,
    filters: payload.filters,
    checkedInAt: Date.now(),
  });
  index.value = 0;
  loadingPeers.value = true;
  toast.success("Location & filters updated");
  setTimeout(() => void refreshRadar(), 150);
}

function handleSavePresence() {
  setPresence({
    caption: captionDraft.value.trim(),
    anonymity: anonymityDraft.value,
    checkedInAt: Date.now(),
  });
  editingPresence.value = false;
  toast.success("Presence updated across your active spaces");
  setTimeout(() => void refreshRadar(), 200);
}

async function handleSayHi(targetDeviceId: string) {
  if (sendingHiId.value) return;
  sendingHiId.value = targetDeviceId;
  try {
    const res = await apiPost<{
      status: "mutual" | "sent";
      chatId?: string | null;
      balance?: RadarBalance;
    }>("/api/spaces/hi", {
      toDeviceId: targetDeviceId,
      anonToken: getAnonToken() || undefined,
    });
    if (res.balance) {
      setRemoteBalance(res.balance);
    }
    if (res.status === "mutual" && res.chatId) {
      try {
        playMatchSound();
      } catch {
        // ignore
      }
      livePeers.value = livePeers.value.map((p) =>
        p.id === targetDeviceId ? { ...p, alreadySentByMe: true, mutualChatId: res.chatId } : p,
      );
      const chatId = res.chatId;
      toast.success("It's mutual!", {
        description: "You both said Hi — opening your private chat.",
        action: {
          label: "Open Chat",
          onClick: () => void navigateTo(`/chat/${chatId}`),
        },
      });
    } else {
      livePeers.value = livePeers.value.map((p) =>
        p.id === targetDeviceId ? { ...p, alreadySentByMe: true } : p,
      );
      toast.success("Hi sent silently", {
        description: "Costs 1 Hi · refunds automatically in 24h if unanswered.",
      });
    }
  } catch (e) {
    toast.error(sanitizeErrorMessage(e, "Could not send Hi right now."));
  } finally {
    sendingHiId.value = null;
  }
}

function handleDmSent(payload: {
  peerId: string;
  status: "pending" | "connected";
  chatId: string | null;
  balance?: RadarBalance;
}) {
  if (payload.balance) setRemoteBalance(payload.balance);
  livePeers.value = livePeers.value.map((p) =>
    p.id === payload.peerId
      ? {
          ...p,
          dmSentByMe: true,
          ...(payload.chatId ? { mutualChatId: payload.chatId } : {}),
        }
      : p,
  );
}

function handlePassCurrent() {
  if (!current.value) return;
  const next = new Set(passedIds.value);
  next.add(current.value.id);
  passedIds.value = next;
  index.value = Math.min(index.value, Math.max(0, peers.value.length - 2));
}
</script>

<template>
  <AppShell title="Radar" :subtitle="headerSubtitle">
    <template v-if="authed" #right>
      <button
        type="button"
        aria-label="Refresh Radar"
        class="theme-motion inline-flex min-h-9 items-center gap-1 rounded-xl border border-border bg-secondary px-2.5 text-xs font-medium text-secondary-foreground hover:bg-secondary/80"
        @click="void refreshRadar()"
      >
        <RefreshCw :class="cn('size-3.5', loadingPeers && 'animate-spin')" aria-hidden="true" />
        <span class="hidden sm:inline">Sync</span>
      </button>
    </template>

    <template v-if="authed" #tabs>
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

    <div v-else class="space-y-4">
      <div
        v-if="!isOnline && peers.length > 0"
        class="surface-card flex items-center justify-between gap-3 border-amber-500/35 bg-amber-500/10 p-3.5 text-xs"
      >
        <p class="text-foreground">
          You are offline — showing previously loaded visitors. Reconnect to send Hi or refresh.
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
        <!-- Notice when a space you were in was deleted by its host -->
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

        <!-- Controls Row: Location & Filters + View Toggle -->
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

        <!-- Active Space Scope Filter (shown when 2+ spaces are active simultaneously) -->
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

        <!-- Inline My Presence Card -->
        <section class="surface-card overflow-hidden">
          <button
            type="button"
            class="theme-motion flex min-h-14 w-full items-center gap-3 p-3.5 text-left hover:bg-secondary/40"
            @click="editingPresence = !editingPresence"
          >
            <CartoonAvatar
              :seed="state.identity?.avatarSeed || state.identity?.publicKeyHex || 'me-local'"
              :size="44"
              :fuzz="state.presence.anonymity"
              :config="state.identity?.avatarConfig"
              :image-url="myAvatarUrl"
            />
            <div class="min-w-0 flex-1">
              <div class="flex items-center gap-2">
                <span class="truncate text-xs font-bold text-foreground">
                  Your Radar card
                </span>
                <span class="shrink-0 font-mono text-[11px] text-primary tabular-nums">
                  {{ Math.round(state.presence.anonymity * 100) }}% blur
                </span>
              </div>
              <p class="truncate text-xs text-muted-foreground">
                {{
                  state.presence.caption
                    ? `“${state.presence.caption}”`
                    : "Tap to update live status note or blur"
                }}
              </p>
            </div>
            <span class="inline-flex shrink-0 items-center gap-1 text-xs font-semibold text-primary">
              <span>{{ editingPresence ? "Hide" : "Edit" }}</span>
              <ChevronUp v-if="editingPresence" class="size-3.5" aria-hidden="true" />
              <ChevronDown v-else class="size-3.5" aria-hidden="true" />
            </span>
          </button>

          <div v-if="editingPresence" class="space-y-4 border-t border-border p-4">
            <div class="flex items-center gap-4">
              <CartoonAvatar
                :seed="state.identity?.avatarSeed || state.identity?.publicKeyHex || 'me-local'"
                :size="64"
                :fuzz="anonymityDraft"
                :config="state.identity?.avatarConfig"
                :image-url="myAvatarUrl"
              />
              <div class="min-w-0 flex-1 space-y-1.5">
                <div class="flex items-center justify-between text-xs">
                  <span class="font-semibold text-foreground">Avatar privacy blur</span>
                  <span class="font-mono text-muted-foreground tabular-nums">
                    {{ Math.round(anonymityDraft * 100) }}%
                  </span>
                </div>
                <input
                  v-model.number="anonymityPercent"
                  type="range"
                  min="0"
                  max="100"
                  step="5"
                  aria-label="Anonymity blur level"
                  class="h-6 w-full cursor-pointer accent-[var(--color-primary)]"
                />
              </div>
            </div>

            <div class="space-y-2">
              <label for="radar-caption" class="block text-xs font-semibold text-foreground">
                Live status note
              </label>
              <input
                id="radar-caption"
                v-model="captionDraft"
                maxlength="60"
                placeholder="What brings you here right now?"
                class="min-h-11 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none focus:border-ring"
              />
              <div class="flex flex-wrap gap-1.5">
                <button
                  v-for="idea in CAPTION_IDEAS"
                  :key="idea"
                  type="button"
                  class="theme-motion min-h-9 rounded-lg border border-border bg-secondary px-2.5 text-[11px] font-medium text-secondary-foreground hover:bg-secondary/80"
                  @click="captionDraft = idea"
                >
                  {{ idea }}
                </button>
              </div>
            </div>

            <div class="flex items-center gap-2">
              <NuxtLink
                to="/profile"
                class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl border border-border bg-secondary px-3.5 text-xs font-semibold text-foreground hover:bg-secondary/80"
              >
                <UserRoundPen class="size-3.5 text-primary" aria-hidden="true" />
                <span>Edit Profile &amp; Avatar</span>
              </NuxtLink>
              <button
                type="button"
                class="theme-motion inline-flex min-h-11 flex-1 items-center justify-center gap-1.5 rounded-xl bg-primary text-xs font-bold text-primary-foreground shadow-soft"
                @click="handleSavePresence"
              >
                <Check class="size-4" aria-hidden="true" />
                <span>Save Presence</span>
              </button>
            </div>
          </div>
        </section>

        <!-- Active Venue Offer Banners -->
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

        <!-- Compact GPS Banner when Open Nearby is active alongside hosted spaces -->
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

        <!-- State A: All spaces paused (symmetric visibility off everywhere) -->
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

        <!-- State B: Only Open Nearby is active, and GPS is not detected yet -->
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

        <!-- State C0: Offline with no cached peers -->
        <OfflineFallbackCard
          v-else-if="!isOnline && peers.length === 0"
          title="You are currently offline"
          description="Live Radar discovery requires an internet connection. Your saved chats and scanner remain available below."
          :retrying="loadingPeers"
          @retry="handleRetryRadar"
        />

        <!-- State C: Loading -->
        <div
          v-else-if="loadingPeers && peers.length === 0"
          class="surface-card flex items-center justify-center gap-2 p-8 text-sm text-muted-foreground"
        >
          <Loader2 class="size-4 animate-spin text-primary" aria-hidden="true" />
          <span>Scanning active spaces…</span>
        </div>

        <!-- State C2: Online error -->
        <div
          v-else-if="radarError && peers.length === 0"
          class="surface-card space-y-3 p-8 text-center"
        >
          <h2 class="font-display text-lg font-bold text-foreground">Radar couldn&apos;t sync</h2>
          <p class="mx-auto max-w-sm text-sm text-muted-foreground">{{ radarError }}</p>
          <button
            type="button"
            class="theme-motion inline-flex min-h-11 items-center gap-1.5 rounded-xl bg-primary px-4 text-xs font-semibold text-primary-foreground shadow-soft"
            @click="void refreshRadar()"
          >
            <RefreshCw class="size-3.5" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>

        <!-- State D: No matching peers -->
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

        <!-- Swipe View -->
        <div v-if="view === 'swipe' && current" class="mx-auto max-w-md space-y-3">
          <RadarCard
            :key="current.id"
            :peer="current"
            :hi-sent="Boolean(current.alreadySentByMe)"
            :hi-busy="sendingHiId === current.id"
            @say-hi="handleSayHi"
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

        <!-- Responsive Grid View -->
        <div
          v-if="view === 'grid' && peers.length > 0"
          class="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3"
        >
          <RadarGridCard
            v-for="p in peers"
            :key="p.id"
            :peer="p"
            :hi-sent="Boolean(p.alreadySentByMe)"
            :hi-busy="sendingHiId === p.id"
            @say-hi="handleSayHi"
            @open-dm="dmTargetPeer = $event"
          />
        </div>
      </div>
    </div>

    <!-- Discovery Location & Filters Sheet -->
    <RadarFilterSheet
      :open="filterSheetOpen"
      :has-open-active="hasOpenActive"
      :location="currentLocation"
      :radius-km="currentRadiusKm"
      :filters="currentFilters"
      @close="filterSheetOpen = false"
      @apply="handleApplyFilters"
    />

    <!-- Direct Message Request Sheet -->
    <DirectMessageSheet
      :open="Boolean(dmTargetPeer)"
      :peer="dmTargetPeer"
      :space-name="dmTargetPeer?.sharedSpaces?.[0]?.name || 'Radar'"
      @close="dmTargetPeer = null"
      @sent="handleDmSent"
    />
  </AppShell>
</template>
