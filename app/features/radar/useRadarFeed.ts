import { computed, onUnmounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { playMatchSound } from "@dropnote/vision-web";
import { apiClient } from "~/adapters/web/apiClient";
import type { RadarPeerView } from "~/components/matchbox/RadarCard.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import {
  TTL_RADAR_CHECKIN_HEARTBEAT_MS,
  TTL_RADAR_FOREGROUND_POLL_MS,
  TTL_RADAR_PEERS_STALE_MS,
} from "~/config/cacheTtls";
import { reverseGeocodeLabel, useUserLocation } from "~/features/location/useUserLocation";
import { isNetworkOfflineError, sanitizeErrorMessage } from "~/utils/sanitize-error";
import { dedupeInflight, readViewCache, writeViewCache } from "~/utils/view-cache";

const RADAR_PEERS_PREFIX = "radar:peers:";
const RADAR_CHECKIN_PREFIX = "radar:checkin:";

interface RadarPeersSnapshot {
  peers: RadarPeerView[];
  needsLocation: boolean;
  openNeedsLocation: boolean;
  allPaused: boolean;
  pausedAwayShortIds: string[];
}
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

export const RADAR_CAPTION_IDEAS = [
  "Waiting for a friend.",
  "Reading / coffee break.",
  "Down to chat.",
] as const;

export function useRadarFeed() {
  const route = useRoute();
  const { authed, ready: authReady, canAccessRadarSpaces, userRadarEnabled } = useAuthed();
  const { ready: deviceReady } = useDeviceIdentity();
  const isOnline = useOnlineStatus();
  const {
    location: sharedLocation,
    status: geoStatus,
    error: geoError,
    detectGps,
    setManualLocation,
    hydrateFromCoarseFallback,
  } = useUserLocation();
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
    syncPools,
  } = useMatchbox();

  const selectedSpaceScope = ref<string>(
    typeof route.query.space === "string" && route.query.space.trim()
      ? route.query.space.trim()
      : "all",
  );

  watch(
    [() => route.query.tab, () => route.query.sub, () => route.query.space, canAccessRadarSpaces] as const,
    ([t, sub, space, canUseRadar]) => {
      if (!canUseRadar) return;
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
  const loadingPeers = ref(false);
  const radarError = ref<string | null>(null);
  const needsLocation = ref(false);
  const openNeedsLocation = ref(false);
  const allPaused = ref(false);
  const pausedAwayShortIds = ref<string[]>([]);
  const hasLoadedPeers = ref(false);
  const passedIds = ref<Set<string>>(new Set());
  const sendingWaveId = ref<string | null>(null);

  function currentSnapshot(): RadarPeersSnapshot {
    return {
      peers: livePeers.value,
      needsLocation: needsLocation.value,
      openNeedsLocation: openNeedsLocation.value,
      allPaused: allPaused.value,
      pausedAwayShortIds: pausedAwayShortIds.value,
    };
  }

  function applySnapshot(snapshot: RadarPeersSnapshot): void {
    livePeers.value = snapshot.peers;
    needsLocation.value = snapshot.needsLocation;
    openNeedsLocation.value = snapshot.openNeedsLocation;
    allPaused.value = snapshot.allPaused;
    pausedAwayShortIds.value = snapshot.pausedAwayShortIds;
    hasLoadedPeers.value = true;
  }

  function persistCurrentSnapshot(): void {
    writeViewCache(`${RADAR_PEERS_PREFIX}${buildRadarQueryKey()}`, currentSnapshot());
  }

  const filterSheetOpen = ref(false);
  const dmTargetPeer = ref<RadarPeerView | null>(null);

  const editingPresence = ref(false);
  const captionDraft = ref(state.value.presence.caption);
  const anonymityDraft = ref(state.value.presence.anonymity);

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
  watch(
    () => state.value.presence.location,
    (loc) => {
      if (loc && !sharedLocation.value) {
        hydrateFromCoarseFallback({ lat: loc.lat, lng: loc.lng, label: loc.label });
      }
    },
    { immediate: true },
  );

  const currentLocation = computed<RadarLocation | null>(() => {
    if (state.value.presence.location) return state.value.presence.location;
    if (sharedLocation.value) {
      return {
        lat: roundCoarseCoord(sharedLocation.value.lat),
        lng: roundCoarseCoord(sharedLocation.value.lng),
        label: sharedLocation.value.label || "Current area",
        detectedAt: sharedLocation.value.updatedAt,
      };
    }
    return null;
  });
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

  watch(activeSpaceIds, (ids) => {
    if (selectedSpaceScope.value !== "all" && !ids.includes(selectedSpaceScope.value)) {
      selectedSpaceScope.value = "all";
    }
  });

  function buildRadarQueryKey(): string {
    const loc = currentLocation.value;
    const filters = currentFilters.value;
    const locPart = loc
      ? `${roundCoarseCoord(loc.lat)},${roundCoarseCoord(loc.lng)}`
      : "noloc";
    const genders = [...filters.genders].sort().join(",");
    return `${activeSpaceIds.value.join(",")}|${locPart}|${currentRadiusKm.value}|${genders}:${filters.minAge}-${filters.maxAge}`;
  }

  async function refreshRadar(
    options: { force?: boolean; forceCheckin?: boolean } = {},
  ) {
    if (!isOnline.value) {
      loadingPeers.value = false;
      return;
    }
    if (!authed.value || !canAccessRadarSpaces.value || !userRadarEnabled.value) {
      livePeers.value = [];
      hasLoadedPeers.value = false;
      loadingPeers.value = false;
      radarError.value = null;
      return;
    }
    const loc = currentLocation.value;
    const filters = currentFilters.value;
    const activeIds = activeSpaceIds.value;

    if (activeIds.length === 0) {
      livePeers.value = [];
      allPaused.value = true;
      needsLocation.value = false;
      openNeedsLocation.value = false;
      hasLoadedPeers.value = true;
      loadingPeers.value = false;
      radarError.value = null;
      return;
    }

    const queryKey = buildRadarQueryKey();
    const peersCacheKey = `${RADAR_PEERS_PREFIX}${queryKey}`;
    const cached = readViewCache<RadarPeersSnapshot>(peersCacheKey, TTL_RADAR_PEERS_STALE_MS);
    if (cached) {
      applySnapshot(cached.data);
      if (!options.force && cached.fresh) {
        loadingPeers.value = false;
        return;
      }
    }

    const checkinKey = `${RADAR_CHECKIN_PREFIX}${queryKey}`;
    const shouldCheckin =
      Boolean(options.forceCheckin) ||
      !readViewCache<boolean>(checkinKey, TTL_RADAR_CHECKIN_HEARTBEAT_MS)?.fresh;

    const run = async () => {
      const seq = ++refreshSeq;
      loadingPeers.value = true;
      radarError.value = null;

      if (shouldCheckin) {
        try {
          const checkinRes = await apiClient.radar.checkin({
            shortIds: activeIds,
            joinedSpaceIds: joinedSpaceIds.value,
            activeSpaceIds: activeIds,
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
          if (seq !== refreshSeq || unmounted) return;
          writeViewCache(checkinKey, true);
          if (checkinRes?.balance) setRemoteBalance(checkinRes.balance);
          if (checkinRes?.missingShortIds?.length) {
            markSpacesRemoved(checkinRes.missingShortIds, true);
          }
        } catch {
          if (seq !== refreshSeq || unmounted) return;
          // keep reading peers even if heartbeat skipped
        }
      }

      try {
        const res = await apiClient.radar.peers({
          shortIds: activeSpaceIds.value,
          ...(loc ? { lat: roundCoarseCoord(loc.lat), lng: roundCoarseCoord(loc.lng) } : {}),
          radiusKm: currentRadiusKm.value,
          filterGenders: filters.genders,
          filterMinAge: filters.minAge,
          filterMaxAge: filters.maxAge,
        });
        if (seq !== refreshSeq || unmounted) return;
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
        const snapshot: RadarPeersSnapshot = {
          peers: res?.peers ?? livePeers.value,
          needsLocation: Boolean(res?.needsLocation),
          openNeedsLocation: Boolean(res?.openNeedsLocation),
          allPaused: Boolean(res?.allPaused),
          pausedAwayShortIds: res?.pausedAwayShortIds ?? [],
        };
        applySnapshot(snapshot);
        writeViewCache(`${RADAR_PEERS_PREFIX}${buildRadarQueryKey()}`, snapshot);
      } catch (e) {
        if (seq !== refreshSeq || unmounted) return;
        if (!isNetworkOfflineError(e)) {
          radarError.value = sanitizeErrorMessage(e, "Could not load nearby visitors right now.");
        }
      } finally {
        if (seq === refreshSeq) {
          loadingPeers.value = false;
        }
      }
    };

    if (options.force) {
      await run();
    } else {
      await dedupeInflight("radar:refresh", run);
    }
  }

  let pollTimer: ReturnType<typeof setTimeout> | null = null;
  let refreshSeq = 0;
  let unmounted = false;

  function canRunRadar(): boolean {
    return (
      !unmounted &&
      authReady.value &&
      authed.value &&
      canAccessRadarSpaces.value &&
      userRadarEnabled.value &&
      deviceReady.value &&
      isOnline.value
    );
  }

  function clearPollTimer() {
    if (pollTimer) {
      clearTimeout(pollTimer);
      pollTimer = null;
    }
  }

  function isTabVisible(): boolean {
    if (typeof document === "undefined") return true;
    return document.visibilityState === "visible";
  }

  function scheduleNextPoll() {
    clearPollTimer();
    if (!canRunRadar() || !isTabVisible()) {
      return;
    }
    pollTimer = setTimeout(() => {
      pollTimer = null;
      if (!canRunRadar() || !isTabVisible()) return;
      void refreshRadar({ force: true }).finally(() => {
        scheduleNextPoll();
      });
    }, TTL_RADAR_FOREGROUND_POLL_MS);
  }

  function onVisibilityChange() {
    if (isTabVisible()) {
      if (!canRunRadar()) return;
      void refreshRadar();
      scheduleNextPoll();
    } else {
      clearPollTimer();
    }
  }

  if (typeof document !== "undefined") {
    document.addEventListener("visibilitychange", onVisibilityChange);
  }

  async function handleRetryRadar() {
    loadingPeers.value = true;
    const ok = await checkConnection();
    if (!ok) {
      loadingPeers.value = false;
      toast.error("Still offline — check your mobile data or Wi-Fi.");
      return;
    }
    await Promise.all([
      syncPools({ force: true }),
      refreshRadar({ force: true, forceCheckin: true }),
    ]);
  }

  let previousSpaceKey: string | null = null;

  watch(
    [
      authReady,
      authed,
      canAccessRadarSpaces,
      userRadarEnabled,
      deviceReady,
      () => activeSpaceIds.value.join(","),
    ],
    ([isAuthReady, isAuthed, canUseRadar, isRadarOptedIn, isDeviceReady, spaceKey]) => {
      clearPollTimer();
      if (!isAuthReady || !isAuthed || !canUseRadar || !isRadarOptedIn) {
        livePeers.value = [];
        hasLoadedPeers.value = false;
        loadingPeers.value = false;
        radarError.value = null;
        previousSpaceKey = null;
        return;
      }
      if (!isDeviceReady) return;
      const spacesChanged = previousSpaceKey !== null && previousSpaceKey !== spaceKey;
      previousSpaceKey = spaceKey;
      void syncPools();
      void refreshRadar(spacesChanged ? { force: true, forceCheckin: true } : undefined);
      scheduleNextPoll();
    },
    { immediate: true },
  );

  watch(isOnline, (online, prev) => {
    if (
      online &&
      prev === false &&
      authReady.value &&
      authed.value &&
      canAccessRadarSpaces.value &&
      userRadarEnabled.value &&
      deviceReady.value
    ) {
      void refreshRadar();
      scheduleNextPoll();
    } else if (!online) {
      clearPollTimer();
    }
  });

  onUnmounted(() => {
    unmounted = true;
    clearPollTimer();
    if (typeof document !== "undefined") {
      document.removeEventListener("visibilitychange", onVisibilityChange);
    }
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
    const detected = await detectGps({ forceFresh: true });
    if (!detected) {
      if (geoError.value) toast.error(geoError.value);
      return;
    }
    const coarseLat = roundCoarseCoord(detected.lat);
    const coarseLng = roundCoarseCoord(detected.lng);

    const label =
      detected.label || (await reverseGeocodeLabel(coarseLat, coarseLng)) || "Current area";
    setPresence({
      location: { lat: coarseLat, lng: coarseLng, label, detectedAt: Date.now() },
      radiusKm: currentRadiusKm.value,
      checkedInAt: Date.now(),
    });
    needsLocation.value = false;
    openNeedsLocation.value = false;
    toast.success(`Location set to ${label} (~1.1 km grid)`);
    setTimeout(() => void refreshRadar({ force: true, forceCheckin: true }), 150);
  }

  function handleApplyFilters(payload: {
    location: RadarLocation | null;
    radiusKm: number;
    filters: RadarFilters;
  }) {
    if (payload.location) {
      setManualLocation({
        lat: payload.location.lat,
        lng: payload.location.lng,
        label: payload.location.label,
        source: "search",
        syncToRadar: false,
      });
    }
    setPresence({
      location: payload.location,
      radiusKm: payload.radiusKm,
      filters: payload.filters,
      checkedInAt: Date.now(),
    });
    index.value = 0;
    toast.success("Location & filters updated");
    setTimeout(() => void refreshRadar({ force: true, forceCheckin: true }), 150);
  }

  function handleSavePresence() {
    setPresence({
      caption: captionDraft.value.trim(),
      anonymity: anonymityDraft.value,
      checkedInAt: Date.now(),
    });
    editingPresence.value = false;
    toast.success("Presence updated across your active spaces");
    setTimeout(() => void refreshRadar({ force: true }), 200);
  }

  async function handleWave(targetDeviceId: string) {
    if (sendingWaveId.value) return;
    sendingWaveId.value = targetDeviceId;
    try {
      const res = await apiClient.radar.wave({
        toDeviceId: targetDeviceId,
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
        persistCurrentSnapshot();
        const chatId = res.chatId;
        toast.success("It's mutual!", {
          description: "You both Waved — opening your private chat.",
          action: {
            label: "Open Chat",
            onClick: () => void navigateTo(`/chat/${chatId}`),
          },
        });
      } else {
        livePeers.value = livePeers.value.map((p) =>
          p.id === targetDeviceId ? { ...p, alreadySentByMe: true } : p,
        );
        persistCurrentSnapshot();
        toast.success("Wave sent silently", {
          description: "Costs 1 Wave · refunds automatically in 24h if unanswered.",
        });
      }
    } catch (e) {
      toast.error(sanitizeErrorMessage(e, "Could not send Wave right now."));
    } finally {
      sendingWaveId.value = null;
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
    persistCurrentSnapshot();
  }

  function handlePassCurrent() {
    if (!current.value) return;
    const next = new Set(passedIds.value);
    next.add(current.value.id);
    passedIds.value = next;
    index.value = Math.min(index.value, Math.max(0, peers.value.length - 2));
  }

  return {
    state,
    authed,
    authReady,
    userRadarEnabled,
    isOnline,
    geoStatus,
    activeSpaceIds,
    removedSpaces,
    dismissRemovedSpace,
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
  };
}
