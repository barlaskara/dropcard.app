import { computed, onUnmounted, ref, watch } from "vue";
import { toast } from "vue-sonner";
import { playMatchSound } from "@dropnote/vision-web";
import { apiClient } from "~/adapters/web/apiClient";
import type { RadarPeerView } from "~/components/matchbox/RadarCard.vue";
import { useAuthed } from "~/composables/useAuthed";
import { useDeviceIdentity } from "~/composables/useDeviceIdentity";
import { useMatchbox } from "~/composables/useMatchbox";
import { checkConnection, useOnlineStatus } from "~/composables/useOnlineStatus";
import { reverseGeocodeLabel, useUserLocation } from "~/features/location/useUserLocation";
import { getAnonToken } from "~/utils/anon";
import { isNetworkOfflineError, sanitizeErrorMessage } from "~/utils/sanitize-error";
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
  const { authed, ready: authReady, canAccessRadarSpaces } = useAuthed();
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
    pendingMatches,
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
  const loadingPeers = ref(true);
  const radarError = ref<string | null>(null);
  const needsLocation = ref(false);
  const openNeedsLocation = ref(false);
  const allPaused = ref(false);
  const pausedAwayShortIds = ref<string[]>([]);
  const passedIds = ref<Set<string>>(new Set());
  const sendingWaveId = ref<string | null>(null);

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

  async function refreshRadar() {
    if (!isOnline.value) {
      loadingPeers.value = false;
      return;
    }
    if (!authed.value || !canAccessRadarSpaces.value) {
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
      const checkinRes = await apiClient.radar.checkin({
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
      const res = await apiClient.radar.peers({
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
      pausedAwayShortIds.value = res?.pausedAwayShortIds ?? [];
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
    [authReady, authed, canAccessRadarSpaces, deviceReady, () => activeSpaceIds.value.join(",")],
    ([isAuthReady, isAuthed, canUseRadar, isDeviceReady]) => {
      if (pollTimer) {
        clearInterval(pollTimer);
        pollTimer = null;
      }
      if (!isAuthReady || !isAuthed || !canUseRadar) {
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
    if (
      online &&
      prev === false &&
      authReady.value &&
      authed.value &&
      canAccessRadarSpaces.value &&
      deviceReady.value
    ) {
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
    loadingPeers.value = true;
    setTimeout(() => void refreshRadar(), 150);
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

  async function handleWave(targetDeviceId: string) {
    if (sendingWaveId.value) return;
    sendingWaveId.value = targetDeviceId;
    try {
      const res = await apiClient.radar.wave({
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
