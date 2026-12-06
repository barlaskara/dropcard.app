import { computed, watch } from "vue";
import { apiClient } from "~/adapters/web/apiClient";
import { useAuthed } from "~/composables/useAuthed";
import {
  hydrateMatchboxState,
  normalizeSpaceLists,
  persistMatchboxState,
  reconcileAppState,
} from "~/features/radar/storage";
import { useMatchSafety } from "~/features/radar/useMatchSafety";
import { useSpaceActions } from "~/features/radar/useSpaceActions";
import { createInitialState } from "~~/shared/matchbox/seed";
import {
  DM_ALLOWANCE,
  DM_REFUND_MS,
  MATCH_EXPIRY_MS,
  MAX_ACTIVE_MATCHES,
  roundCoarseCoord,
  WAVE_ALLOWANCE,
  WAVE_REFUND_MS,
  type AppState,
  type Identity,
  type PresenceSetup,
  type RadarBalance,
  type RemovedSpaceNotice,
  type ThemeName,
} from "~~/shared/matchbox/types";

let syncStarted = false;

export function useMatchbox() {
  const state = useState<AppState>("matchbox-state", () => createInitialState());
  const loaded = useState<boolean>("matchbox-loaded", () => false);
  const remoteBalance = useState<RadarBalance | null>("matchbox-remote-balance", () => null);
  const remotePhotoUrl = useState<string | null>("matchbox-remote-photo-url", () => null);
  const remoteAvatarMode = useState<"photo" | "cartoon">("matchbox-remote-avatar-mode", () => "cartoon");
  const pausedAwaySpaceIds = useState<string[]>("matchbox-paused-away-spaces", () => []);
  const { authed, canAccessRadarSpaces } = useAuthed();

  const joinedSpaceIds = computed(() => normalizeSpaceLists(state.value.presence).joinedSpaceIds);
  const activeSpaceIds = computed(() => normalizeSpaceLists(state.value.presence).activeSpaceIds);
  const removedSpaces = computed<RemovedSpaceNotice[]>(() => state.value.removedSpaces ?? []);

  const isSpaceJoined = (poolId: string) => joinedSpaceIds.value.includes(poolId);
  const isSpaceActive = (poolId: string) => activeSpaceIds.value.includes(poolId);
  const isSpacePausedAway = (poolId: string) => pausedAwaySpaceIds.value.includes(poolId);

  const dismissRemovedSpace = (poolId: string) => {
    state.value = {
      ...state.value,
      removedSpaces: (state.value.removedSpaces ?? []).filter((r) => r.id !== poolId),
    };
  };

  const setRemoteBalance = (next: RadarBalance | null) => {
    remoteBalance.value = next;
  };

  const setRemoteAvatar = (mode: "photo" | "cartoon", photoUrl: string | null) => {
    remoteAvatarMode.value = mode;
    remotePhotoUrl.value = photoUrl;
  };

  const syncAccountBalance = async () => {
    if (!authed.value) {
      remoteBalance.value = null;
      return;
    }
    try {
      const res = await apiClient.profile.get();
      if (res?.balance) {
        remoteBalance.value = res.balance;
      }
      if (res) {
        remoteAvatarMode.value = res.avatar_mode === "photo" && res.photo_url ? "photo" : "cartoon";
        remotePhotoUrl.value = res.photo_url ?? null;

        const curPresence = state.value.presence;
        const normalized = normalizeSpaceLists(curPresence);
        const isFreshLocal = !curPresence.checkedInAt || curPresence.checkedInAt === 0;
        const nextJoined =
          isFreshLocal && res.joinedSpaceIds && res.joinedSpaceIds.length > 0
            ? Array.from(new Set(["open", ...res.joinedSpaceIds]))
            : normalized.joinedSpaceIds;
        const nextActive =
          isFreshLocal && res.activeSpaceIds !== undefined
            ? res.activeSpaceIds.filter((id) => nextJoined.includes(id))
            : normalized.activeSpaceIds;

        const nextLocation =
          curPresence.location ??
          (res.location
            ? {
                lat: roundCoarseCoord(res.location.lat),
                lng: roundCoarseCoord(res.location.lng),
                label: res.location.label,
              }
            : null);

        const nextPresence: PresenceSetup = {
          ...curPresence,
          joinedSpaceIds: nextJoined,
          activeSpaceIds: nextActive,
          pool: nextActive[0] ?? "open",
          ...(nextLocation ? { location: nextLocation } : {}),
          ...(res.radiusKm && !curPresence.radiusKm ? { radiusKm: res.radiusKm } : {}),
          ...(res.filters && !curPresence.filters ? { filters: res.filters } : {}),
        };
        state.value = { ...state.value, presence: nextPresence };

        if (state.value.identity && res.avatar_config && !state.value.identity.avatarConfig) {
          state.value = {
            ...state.value,
            identity: {
              ...state.value.identity,
              avatarConfig: res.avatar_config,
              anonymity: res.anonymity ?? state.value.identity.anonymity,
            },
          };
        }
      }
    } catch {
      /* ignore */
    }
  };

  const spaceActions = useSpaceActions({
    state,
    authed,
    radarSpacesEnabled: canAccessRadarSpaces,
    remoteBalance,
    pausedAwaySpaceIds,
    joinedSpaceIds,
    activeSpaceIds,
    isSpaceActive,
  });

  const safety = useMatchSafety(state);

  const hydrateAndStartSync = () => {
    if (!import.meta.client || syncStarted) return;
    syncStarted = true;
    const hydrated = hydrateMatchboxState();
    if (hydrated) {
      state.value = hydrated;
    }
    loaded.value = true;

    watch(
      state,
      (val) => {
        if (!loaded.value) return;
        persistMatchboxState(val);
      },
      { deep: true },
    );

    watch(
      [authed, canAccessRadarSpaces],
      ([isAuthed, canUseRadar]) => {
        if (isAuthed) {
          if (canUseRadar) {
            void spaceActions.syncPools();
          }
          void syncAccountBalance();
        } else {
          remoteBalance.value = null;
        }
      },
      { immediate: true },
    );

    setInterval(() => {
      if (
        authed.value &&
        canAccessRadarSpaces.value &&
        (typeof navigator === "undefined" || navigator.onLine !== false) &&
        (typeof document === "undefined" || document.visibilityState !== "hidden")
      ) {
        void spaceActions.syncPools();
      }
    }, 30_000);
    setInterval(() => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
      const next = reconcileAppState(state.value);
      if (next !== state.value) {
        state.value = next;
      }
    }, 15_000);
  };

  const waveBalance = computed(() => {
    if (authed.value && remoteBalance.value) {
      return remoteBalance.value.waveRemaining;
    }
    const spent = (state.value.waves ?? []).filter(
      (w) => w.status === "sent" || w.status === "accepted",
    ).length;
    return Math.max(0, WAVE_ALLOWANCE - spent);
  });

  const dmBalance = computed(() => {
    if (authed.value && remoteBalance.value) {
      return remoteBalance.value.dmRemaining;
    }
    return DM_ALLOWANCE;
  });

  const activeMatches = computed(() => state.value.matches.filter((m) => m.status === "active"));
  const activeMatchCount = computed(() =>
    authed.value && remoteBalance.value?.activeMatchCount !== undefined
      ? remoteBalance.value.activeMatchCount
      : activeMatches.value.length,
  );
  const pendingMatches = computed(() => state.value.matches.filter((m) => m.status === "pending"));
  const peer = (id: string) => state.value.peers.find((p) => p.id === id);

  const setTheme = (theme: ThemeName) => {
    state.value = { ...state.value, theme };
  };

  const completeOnboarding = (identity: Identity) => {
    state.value = { ...state.value, identity, onboarded: true };
  };

  const setIdentity = (patch: Partial<Identity>) => {
    if (!state.value.identity) return;
    state.value = { ...state.value, identity: { ...state.value.identity, ...patch } };
  };

  return {
    state,
    loaded,
    hydrateAndStartSync,
    joinedSpaceIds,
    activeSpaceIds,
    pausedAwaySpaceIds,
    removedSpaces,
    dismissRemovedSpace,
    markSpacesRemoved: spaceActions.markSpacesRemoved,
    markSpacesHostPaused: spaceActions.markSpacesHostPaused,
    isSpaceJoined,
    isSpaceActive,
    isSpacePausedAway,
    setSpaceActive: spaceActions.setSpaceActive,
    leaveSpace: spaceActions.leaveSpace,
    remoteBalance,
    remotePhotoUrl,
    remoteAvatarMode,
    setRemoteBalance,
    setRemoteAvatar,
    syncAccountBalance,
    syncPools: spaceActions.syncPools,
    waveBalance,
    dmBalance,
    activeMatches,
    activeMatchCount,
    pendingMatches,
    peer,
    setTheme,
    completeOnboarding,
    setIdentity,
    setPresence: spaceActions.setPresence,
    sendWave: safety.sendWave,
    sendMessageRequest: safety.sendMessageRequest,
    passPeer: safety.passPeer,
    closeMatch: safety.closeMatch,
    isBlocked: safety.isBlocked,
    blockTarget: safety.blockTarget,
    unblockTarget: safety.unblockTarget,
    reportTarget: safety.reportTarget,
    poolLiveCount: spaceActions.poolLiveCount,
    createPool: spaceActions.createPool,
    clearSpace: spaceActions.clearSpace,
    updateSpaceSettings: spaceActions.updateSpaceSettings,
    upsertPoolOfferItem: spaceActions.upsertPoolOfferItem,
    deletePoolOfferItem: spaceActions.deletePoolOfferItem,
    updatePoolOffer: spaceActions.updatePoolOffer,
    redeemMatchOffer: spaceActions.redeemMatchOffer,
    togglePoolActive: spaceActions.togglePoolActive,
    deletePool: spaceActions.deletePool,
    joinSpacePool: spaceActions.joinSpacePool,
    joinAndVerifySpace: spaceActions.joinAndVerifySpace,
    lookupSpace: spaceActions.lookupSpace,
    lookupAndJoinSpace: spaceActions.lookupAndJoinSpace,
  };
}

export { WAVE_ALLOWANCE, DM_ALLOWANCE, MAX_ACTIVE_MATCHES, WAVE_REFUND_MS, DM_REFUND_MS, MATCH_EXPIRY_MS };
