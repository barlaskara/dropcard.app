import { computed, watch } from "vue";
import { toast } from "vue-sonner";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
import { readSavedTheme } from "~/utils/theme";
import { useAuthed } from "~/composables/useAuthed";
import { LEGACY_SAMPLE_POOL_IDS, OPEN_POOL, createInitialState } from "~~/shared/matchbox/seed";
import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  DM_ALLOWANCE,
  DM_REFUND_MS,
  HI_ALLOWANCE,
  HI_REFUND_MS,
  MATCH_EXPIRY_MS,
  MAX_ACTIVE_MATCHES,
  roundCoarseCoord,
  type AppState,
  type GenderOption,
  type Identity,
  type MatchPool,
  type PoolCategory,
  type PoolOffer,
  type PresenceSetup,
  type RadarBalance,
  type RadarFilters,
  type RadarLocation,
  type RemovedSpaceNotice,
  type ReportReason,
  type ReportRecord,
  type ReportTargetKind,
  type ThemeName,
} from "~~/shared/matchbox/types";

const STORAGE_KEY = "matchbox.state.v2";
const LEGACY_STORAGE_KEY = "matchbox.state.v1";

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

function normalizeSpaceLists(presence: PresenceSetup): {
  joinedSpaceIds: string[];
  activeSpaceIds: string[];
  pool: string;
} {
  const baseJoined =
    presence.joinedSpaceIds && presence.joinedSpaceIds.length > 0
      ? presence.joinedSpaceIds
      : Array.from(new Set(["open", presence.pool || "open"]));
  const joinedSpaceIds = Array.from(new Set(["open", ...baseJoined.filter(Boolean)]));

  const baseActive =
    presence.activeSpaceIds !== undefined
      ? presence.activeSpaceIds
      : [presence.pool || "open"];
  const activeSpaceIds = Array.from(
    new Set(baseActive.filter((id) => joinedSpaceIds.includes(id))),
  );
  const pool = activeSpaceIds[0] ?? presence.pool ?? "open";
  return { joinedSpaceIds, activeSpaceIds, pool };
}

function reconcile(state: AppState, now = Date.now()): AppState {
  let changed = false;
  const his = state.his.map((hi) => {
    if (hi.status === "sent" && now - hi.sentAt > HI_REFUND_MS) {
      changed = true;
      return { ...hi, status: "refunded" as const };
    }
    return hi;
  });

  const matches = state.matches.map((m) => {
    if (m.status !== "active") return m;
    if (!m.lastMessageAt && now - m.createdAt > MATCH_EXPIRY_MS) {
      changed = true;
      return { ...m, status: "expired" as const };
    }
    return m;
  });

  const activeCount = matches.filter((m) => m.status === "active").length;
  let promoted = 0;
  const promotedMatches = matches.map((m) => {
    if (m.status === "pending" && activeCount + promoted < MAX_ACTIVE_MATCHES) {
      promoted += 1;
      changed = true;
      return { ...m, status: "active" as const, createdAt: now };
    }
    return m;
  });

  if (!changed) return state;
  return { ...state, his, matches: promotedMatches };
}

export function useMatchbox() {
  const state = useState<AppState>("matchbox-state", () => createInitialState());
  const loaded = useState<boolean>("matchbox-loaded", () => false);
  const remoteBalance = useState<RadarBalance | null>("matchbox-remote-balance", () => null);
  const remotePhotoUrl = useState<string | null>("matchbox-remote-photo-url", () => null);
  const remoteAvatarMode = useState<"photo" | "cartoon">("matchbox-remote-avatar-mode", () => "cartoon");
  const { authed } = useAuthed();

  const joinedSpaceIds = computed(() => normalizeSpaceLists(state.value.presence).joinedSpaceIds);
  const activeSpaceIds = computed(() => normalizeSpaceLists(state.value.presence).activeSpaceIds);
  const removedSpaces = computed<RemovedSpaceNotice[]>(() => state.value.removedSpaces ?? []);

  const isSpaceJoined = (poolId: string) => joinedSpaceIds.value.includes(poolId);
  const isSpaceActive = (poolId: string) => activeSpaceIds.value.includes(poolId);

  const dismissRemovedSpace = (poolId: string) => {
    state.value = {
      ...state.value,
      removedSpaces: (state.value.removedSpaces ?? []).filter((r) => r.id !== poolId),
    };
  };

  const formatFallbackSpaceName = (id: string) =>
    id
      .replace(/-[a-z0-9]{4}$/i, "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()) || "Hosted Space";

  /**
   * Called when server reports joined spaces that were deleted or expired by their host.
   * Immediately checks the member out and records a dismissible UI notice.
   */
  const markSpacesRemoved = (missingIds: string[], notifyToast = true): RemovedSpaceNotice[] => {
    const cleanIds = Array.from(
      new Set(missingIds.filter((id) => typeof id === "string" && id.length > 0 && id !== "open")),
    );
    if (cleanIds.length === 0) return [];

    const missingSet = new Set(cleanIds);
    const s = state.value;
    const poolsById = new Map(s.pools.map((p) => [p.id, p]));
    const existingNotices = new Map((s.removedSpaces ?? []).map((n) => [n.id, n]));
    const newlyAdded: RemovedSpaceNotice[] = [];
    const now = Date.now();

    for (const id of cleanIds) {
      const pool = poolsById.get(id);
      // Only show member closure notice if user was actually joined (not a host who just clicked delete locally)
      const wasJoined = (s.presence.joinedSpaceIds ?? []).includes(id) || s.presence.pool === id;
      if (wasJoined && !existingNotices.has(id)) {
        const notice: RemovedSpaceNotice = {
          id,
          name: pool?.name ?? formatFallbackSpaceName(id),
          removedAt: now,
          reason: "deleted",
        };
        existingNotices.set(id, notice);
        newlyAdded.push(notice);
      }
    }

    const norm = normalizeSpaceLists(s.presence);
    const nextJoined = norm.joinedSpaceIds.filter((id) => !missingSet.has(id));
    if (!nextJoined.includes("open")) nextJoined.unshift("open");
    const nextActive = norm.activeSpaceIds.filter((id) => !missingSet.has(id));

    state.value = {
      ...s,
      pools: s.pools.filter((p) => p.id === "open" || !missingSet.has(p.id)),
      removedSpaces: Array.from(existingNotices.values()).slice(0, 12),
      presence: {
        ...s.presence,
        joinedSpaceIds: nextJoined,
        activeSpaceIds: nextActive,
        pool: nextActive[0] ?? "open",
      },
    };

    if (notifyToast && newlyAdded.length > 0 && import.meta.client) {
      const names = newlyAdded.map((n) => n.name).join(", ");
      toast.info(
        newlyAdded.length === 1 ? `${names} was closed by the host` : "Spaces closed by host",
        {
          description:
            "You were automatically checked out. You can remove the notice under Spaces.",
        },
      );
    }

    return newlyAdded;
  };

  const markSpacesHostPaused = (pausedIds: string[]) => {
    if (!pausedIds.length) return;
    const pausedSet = new Set(pausedIds);
    let changed = false;
    const nextPools = state.value.pools.map((p) => {
      if (pausedSet.has(p.id) && p.active) {
        changed = true;
        return { ...p, active: false, remoteVisitors: 0 };
      }
      return p;
    });
    if (changed) {
      state.value = { ...state.value, pools: nextPools };
    }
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
      const res = await apiPost<{
        balance?: RadarBalance;
        photo_url?: string | null;
        avatar_mode?: "photo" | "cartoon";
        avatar_config?: Identity["avatarConfig"] | null;
        anonymity?: number;
        location?: RadarLocation | null;
        radiusKm?: number;
        joinedSpaceIds?: string[];
        activeSpaceIds?: string[];
        filters?: RadarFilters;
      }>("/api/profile/get", {});
      if (res?.balance) {
        remoteBalance.value = res.balance;
      }
      if (res) {
        remoteAvatarMode.value = res.avatar_mode === "photo" && res.photo_url ? "photo" : "cartoon";
        remotePhotoUrl.value = res.photo_url ?? null;

        const curPresence = state.value.presence;
        const normalized = normalizeSpaceLists(curPresence);
        // Only hydrate server space lists on a fresh device (never union stale server lists over a recent local check-out)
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
      /* ignore offline */
    }
  };

  const syncPools = async () => {
    if (!authed.value) return;
    try {
      const currentJoinedNonOpen = joinedSpaceIds.value.filter((id) => id !== "open");
      const res = await apiPost<{
        pools: Array<{
          id: string;
          name: string;
          category: string;
          blurb: string;
          hostedByMe: boolean;
          active: boolean;
          createdAt: number;
          liveVisitors: number;
          offer?: PoolOffer;
        }>;
        missingShortIds?: string[];
      }>("/api/spaces/snapshot", {
        anonToken: getAnonToken() || undefined,
        joinedShortIds: currentJoinedNonOpen,
      });
      if (!res) return;

      // Authoritatively replace non-open pools with only what the user hosts or has joined
      const s = state.value;
      const existingById = new Map(s.pools.map((p) => [p.id, p]));
      const nextPools: MatchPool[] = [];

      const remoteOpen = (res.pools ?? []).find((p) => p.id === "open");
      const existingOpen = existingById.get("open") ?? { ...OPEN_POOL };
      nextPools.push({
        ...existingOpen,
        remoteVisitors: remoteOpen?.liveVisitors ?? existingOpen.remoteVisitors ?? 0,
      });

      const joinedSet = new Set(normalizeSpaceLists(s.presence).joinedSpaceIds);

      for (const remote of res.pools ?? []) {
        if (remote.id === "open") continue;
        // Keep only spaces hosted by me OR spaces I am currently joined into
        if (!remote.hostedByMe && !joinedSet.has(remote.id)) continue;

        const existing = existingById.get(remote.id);
        nextPools.push({
          id: remote.id,
          name: remote.name,
          kind: "space",
          category: (remote.category as PoolCategory) ?? existing?.category ?? "other",
          blurb: remote.blurb || existing?.blurb || "",
          hostedByMe: remote.hostedByMe,
          active: remote.active,
          createdAt: existing?.createdAt ?? remote.createdAt,
          remoteVisitors: remote.liveVisitors,
          offer: remote.offer
            ? {
                ...remote.offer,
                redemptions: Math.max(
                  remote.offer.redemptions,
                  existing?.offer?.redemptions ?? 0,
                ),
              }
            : undefined,
        });
      }

      state.value = { ...s, pools: nextPools };

      if (res.missingShortIds && res.missingShortIds.length > 0) {
        markSpacesRemoved(res.missingShortIds, true);
      }
    } catch {
      /* ignore offline / mock errors */
    }
  };

  const hydrateAndStartSync = () => {
    if (!import.meta.client || loaded.value) return;
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw) as AppState;
        if (parsed?.version === 1) {
          const pools =
            parsed.pools && parsed.pools.length > 0
              ? parsed.pools.filter((p) => !LEGACY_SAMPLE_POOL_IDS.has(p.id))
              : [{ ...OPEN_POOL }];
          if (!pools.some((p) => p.id === "open")) {
            pools.unshift({ ...OPEN_POOL });
          }
          const rawPresence = parsed.presence ?? createInitialState().presence;
          const norm = normalizeSpaceLists(rawPresence);
          const cleanLocation = rawPresence.location
            ? {
                ...rawPresence.location,
                lat: roundCoarseCoord(rawPresence.location.lat),
                lng: roundCoarseCoord(rawPresence.location.lng),
              }
            : rawPresence.location;

          const preferredTheme = readSavedTheme();

          state.value = reconcile({
            ...parsed,
            theme: preferredTheme,
            blocked: parsed.blocked ?? [],
            reports: parsed.reports ?? [],
            redeemedOfferKeys: parsed.redeemedOfferKeys ?? [],
            removedSpaces: parsed.removedSpaces ?? [],
            presence: {
              ...rawPresence,
              ...norm,
              location: cleanLocation,
            },
            pools,
            peers: (parsed.peers ?? []).filter((p) => !LEGACY_SAMPLE_POOL_IDS.has(p.pool)),
          });
        }
      } else {
        const legacyRaw = localStorage.getItem(LEGACY_STORAGE_KEY);
        if (legacyRaw) {
          const legacy = JSON.parse(legacyRaw) as AppState;
          if (legacy?.version === 1) {
            const customPools = (legacy.pools ?? []).filter(
              (p) => p.id === "open" || !LEGACY_SAMPLE_POOL_IDS.has(p.id),
            );
            if (!customPools.some((p) => p.id === "open")) {
              customPools.unshift({ ...OPEN_POOL });
            }
            const nextPool =
              legacy.presence?.pool && !LEGACY_SAMPLE_POOL_IDS.has(legacy.presence.pool)
                ? legacy.presence.pool
                : "open";
            state.value = {
              ...createInitialState(readSavedTheme()),
              onboarded: Boolean(legacy.onboarded),
              identity: legacy.identity ?? null,
              blocked: legacy.blocked ?? [],
              reports: legacy.reports ?? [],
              redeemedOfferKeys: legacy.redeemedOfferKeys ?? [],
              presence: {
                ...(legacy.presence ?? createInitialState().presence),
                pool: nextPool,
                joinedSpaceIds: Array.from(new Set(["open", nextPool])),
                activeSpaceIds: [nextPool],
              },
              pools: customPools,
            };
          }
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
    loaded.value = true;

    watch(
      state,
      (val) => {
        if (!loaded.value) return;
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(val));
        } catch {
          /* ignore */
        }
      },
      { deep: true },
    );

    watch(
      authed,
      (isAuthed) => {
        if (isAuthed) {
          void syncPools();
          void syncAccountBalance();
        } else {
          remoteBalance.value = null;
        }
      },
      { immediate: true },
    );

    setInterval(() => {
      if (authed.value) void syncPools();
    }, 30000);
    setInterval(() => {
      state.value = reconcile(state.value);
    }, 15000);
  };

  const hiBalance = computed(() => {
    if (authed.value && remoteBalance.value) {
      return remoteBalance.value.hiRemaining;
    }
    const spent = state.value.his.filter((h) => h.status === "sent" || h.status === "accepted").length;
    return Math.max(0, HI_ALLOWANCE - spent);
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

  const pushCheckinHeartbeat = (merged: PresenceSetup, clearLoc = false) => {
    if (!authed.value) return;
    const norm = normalizeSpaceLists(merged);
    const loc = merged.location;
    const filters = merged.filters;

    void apiPost<{
      ok: boolean;
      liveVisitors: number;
      liveVisitorsBySpace?: Record<string, number>;
      missingShortIds?: string[];
      balance?: RadarBalance;
    }>("/api/spaces/checkin", {
      shortIds: norm.activeSpaceIds,
      joinedSpaceIds: norm.joinedSpaceIds,
      activeSpaceIds: norm.activeSpaceIds,
      anonToken: getAnonToken() || undefined,
      caption: merged.caption,
      anonymity: merged.anonymity,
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
      ...(clearLoc ? { clearLocation: true } : {}),
      radiusKm: merged.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
      ...(filters
        ? {
            filterGenders: filters.genders as GenderOption[],
            filterMinAge: filters.minAge ?? DEFAULT_MIN_AGE,
            filterMaxAge: filters.maxAge ?? DEFAULT_MAX_AGE,
          }
        : {}),
    })
      .then((res) => {
        if (res?.balance) {
          remoteBalance.value = res.balance;
        }
        if (res?.ok && res.liveVisitorsBySpace) {
          const map = res.liveVisitorsBySpace;
          state.value = {
            ...state.value,
            pools: state.value.pools.map((p) =>
              map[p.id] !== undefined ? { ...p, remoteVisitors: map[p.id] } : p,
            ),
          };
        }
        if (res?.missingShortIds && res.missingShortIds.length > 0) {
          markSpacesRemoved(res.missingShortIds, true);
        }
      })
      .catch(() => {});
  };

  const setPresence = (patch: Partial<PresenceSetup>) => {
    const cleanPatch: Partial<PresenceSetup> = { ...patch };
    if (cleanPatch.location) {
      cleanPatch.location = {
        ...cleanPatch.location,
        lat: roundCoarseCoord(cleanPatch.location.lat),
        lng: roundCoarseCoord(cleanPatch.location.lng),
      };
    }

    const rawMerged: PresenceSetup = { ...state.value.presence, ...cleanPatch };
    // If caller set a single pool explicitly without joined/active arrays, ensure it's joined & active
    if (patch.pool !== undefined && patch.activeSpaceIds === undefined) {
      const prevNorm = normalizeSpaceLists(state.value.presence);
      rawMerged.joinedSpaceIds = Array.from(new Set([...prevNorm.joinedSpaceIds, patch.pool]));
      rawMerged.activeSpaceIds = Array.from(new Set([...prevNorm.activeSpaceIds, patch.pool]));
    }
    const norm = normalizeSpaceLists(rawMerged);
    const merged: PresenceSetup = { ...rawMerged, ...norm };
    state.value = { ...state.value, presence: merged };

    if (
      patch.pool !== undefined ||
      patch.joinedSpaceIds !== undefined ||
      patch.activeSpaceIds !== undefined ||
      patch.caption !== undefined ||
      patch.anonymity !== undefined ||
      patch.checkedInAt !== undefined ||
      patch.location !== undefined ||
      patch.radiusKm !== undefined ||
      patch.filters !== undefined
    ) {
      pushCheckinHeartbeat(merged, patch.location === null);
    }
  };

  /** Symmetric per-space visibility toggle: Visible <-> Paused */
  const setSpaceActive = async (poolId: string, active: boolean) => {
    const norm = normalizeSpaceLists(state.value.presence);
    const nextJoined = Array.from(new Set(["open", ...norm.joinedSpaceIds, poolId]));
    const nextActive = active
      ? Array.from(new Set([...norm.activeSpaceIds, poolId]))
      : norm.activeSpaceIds.filter((id) => id !== poolId);

    const merged: PresenceSetup = {
      ...state.value.presence,
      joinedSpaceIds: nextJoined,
      activeSpaceIds: nextActive,
      pool: nextActive[0] ?? "open",
      checkedInAt: Date.now(),
    };
    state.value = { ...state.value, presence: merged };

    if (!authed.value) return;

    if (active) {
      pushCheckinHeartbeat(merged, false);
    } else {
      try {
        const res = await apiPost<{ ok: boolean; liveVisitors: number }>("/api/spaces/checkout", {
          shortId: poolId,
          leave: false,
          anonToken: getAnonToken() || undefined,
        });
        if (res?.ok) {
          state.value = {
            ...state.value,
            pools: state.value.pools.map((p) =>
              p.id === poolId ? { ...p, remoteVisitors: res.liveVisitors } : p,
            ),
          };
        }
      } catch {
        /* ignore */
      }
    }
  };

  /** Check Out (Leave) a hosted space: removes server check-in, removes from joinedSpaceIds, and drops non-hosted pool from local cache */
  const leaveSpace = async (poolId: string) => {
    if (poolId === "open") {
      await setSpaceActive("open", false);
      return;
    }
    const norm = normalizeSpaceLists(state.value.presence);
    const nextJoined = norm.joinedSpaceIds.filter((id) => id !== poolId);
    const nextActive = norm.activeSpaceIds.filter((id) => id !== poolId);

    const merged: PresenceSetup = {
      ...state.value.presence,
      joinedSpaceIds: nextJoined.length > 0 ? nextJoined : ["open"],
      activeSpaceIds: nextActive,
      pool: nextActive[0] ?? "open",
      checkedInAt: Date.now(),
    };
    // Remove non-hosted spaces from local pools immediately so they disappear cleanly after check-out;
    // keep host-owned spaces in state.pools so they stay visible under Host Mode.
    const nextPools = state.value.pools.filter((p) => p.id !== poolId || Boolean(p.hostedByMe));
    state.value = {
      ...state.value,
      pools: nextPools,
      presence: merged,
    };

    if (!authed.value) return;
    try {
      const res = await apiPost<{ ok: boolean; liveVisitors: number }>("/api/spaces/checkout", {
        shortId: poolId,
        leave: true,
        anonToken: getAnonToken() || undefined,
      });
      if (res?.ok) {
        state.value = {
          ...state.value,
          pools: state.value.pools.map((p) =>
            p.id === poolId ? { ...p, remoteVisitors: res.liveVisitors } : p,
          ),
        };
      }
    } catch {
      /* ignore */
    }
  };

  const spendHi = (s: AppState) =>
    HI_ALLOWANCE - s.his.filter((h) => h.status === "sent" || h.status === "accepted").length;

  const sendHi = (peerId: string): { result: "mutual" | "pending" | "sent" | "no-balance" } => {
    const s = state.value;
    if (spendHi(s) <= 0) return { result: "no-balance" };
    const target = s.peers.find((p) => p.id === peerId);
    const now = Date.now();
    const mutual = !!target?.sentYouHi;
    const activeCount = s.matches.filter((m) => m.status === "active").length;
    const outcome = mutual ? (activeCount >= MAX_ACTIVE_MATCHES ? "pending" : "mutual") : "sent";

    const his = [
      ...s.his,
      {
        id: uid("hi"),
        peerId,
        sentAt: now,
        status: mutual ? ("accepted" as const) : ("sent" as const),
        kind: "hi" as const,
      },
    ];
    const matches = mutual
      ? [
          ...s.matches,
          {
            id: uid("match"),
            peerId,
            createdAt: now,
            status: activeCount >= MAX_ACTIVE_MATCHES ? ("pending" as const) : ("active" as const),
          },
        ]
      : s.matches;

    state.value = { ...s, his, matches };
    return { result: outcome };
  };

  const sendMessageRequest = (peerId: string, note: string): { result: "sent" | "no-balance" } => {
    const s = state.value;
    if (spendHi(s) <= 0) return { result: "no-balance" };
    state.value = {
      ...s,
      his: [
        ...s.his,
        { id: uid("req"), peerId, sentAt: Date.now(), status: "sent" as const, note, kind: "request" as const },
      ],
    };
    return { result: "sent" };
  };

  const passPeer = (peerId: string) => {
    state.value = {
      ...state.value,
      peers: state.value.peers.map((p) => (p.id === peerId ? { ...p, presence: "left" as const } : p)),
    };
  };

  const closeMatch = (matchId: string) => {
    state.value = reconcile({
      ...state.value,
      matches: state.value.matches.map((m) => (m.id === matchId ? { ...m, status: "closed" as const } : m)),
    });
  };

  const isBlocked = (id: string) => state.value.blocked.includes(id);

  const blockTarget = (id: string, kind: ReportTargetKind) => {
    const s = state.value;
    const blocked = s.blocked.includes(id) ? s.blocked : [...s.blocked, id];
    if (kind === "thread") {
      state.value = {
        ...s,
        blocked,
        matches: s.matches.map((m) => (m.threadId === id ? { ...m, status: "closed" as const } : m)),
      };
      return;
    }
    state.value = {
      ...s,
      blocked,
      peers: s.peers.map((p) => (p.id === id ? { ...p, presence: "left" as const } : p)),
      matches: s.matches.map((m) => (m.peerId === id ? { ...m, status: "closed" as const } : m)),
    };
  };

  const unblockTarget = (id: string) => {
    state.value = { ...state.value, blocked: state.value.blocked.filter((b) => b !== id) };
  };

  const reportTarget = (input: {
    targetId: string;
    targetKind: ReportTargetKind;
    reason: ReportReason;
    note?: string;
    blocked: boolean;
  }) => {
    const record: ReportRecord = {
      id: uid("rep"),
      targetId: input.targetId,
      targetKind: input.targetKind,
      reason: input.reason,
      note: input.note,
      at: Date.now(),
      blocked: input.blocked,
    };
    state.value = { ...state.value, reports: [record, ...state.value.reports] };
  };

  const poolLiveCount = (poolId: string) => {
    const peerCount = state.value.peers.filter((p) => p.pool === poolId && p.presence !== "left").length;
    const poolRecord = state.value.pools.find((p) => p.id === poolId);
    if (poolId === "open") {
      const hasGps = Boolean(state.value.presence.location);
      const localSelf = isSpaceActive("open") && hasGps ? 1 : 0;
      const remoteCount = poolRecord?.remoteVisitors ?? 0;
      return peerCount + Math.max(localSelf, remoteCount);
    }
    if (poolRecord && !poolRecord.active) return 0;
    const localSelf = isSpaceActive(poolId) ? 1 : 0;
    const remoteCount = poolRecord?.remoteVisitors ?? 0;
    return peerCount + Math.max(localSelf, remoteCount);
  };

  const createPool = (input: {
    name: string;
    category: PoolCategory;
    blurb?: string;
    offer?: Omit<PoolOffer, "redemptions">;
  }): MatchPool => {
    const cleanName = input.name.trim() || "Untitled Space";
    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20);
    const id = `${slug || "space"}-${Math.random().toString(36).slice(2, 6)}`;
    const pool: MatchPool = {
      id,
      name: cleanName,
      kind: "space",
      category: input.category,
      blurb:
        input.blurb?.trim() ||
        "Hosted space · scan the printed table QR or enter the space code to check in.",
      hostedByMe: true,
      active: true,
      createdAt: Date.now(),
      ...(input.offer ? { offer: { ...input.offer, redemptions: 0 } } : {}),
    };
    const norm = normalizeSpaceLists(state.value.presence);
    const nextJoined = Array.from(new Set([...norm.joinedSpaceIds, id]));
    const nextActive = Array.from(new Set([...norm.activeSpaceIds, id]));
    const nextPresence: PresenceSetup = {
      ...state.value.presence,
      joinedSpaceIds: nextJoined,
      activeSpaceIds: nextActive,
      pool: nextActive[0] ?? id,
      checkedInAt: Date.now(),
    };
    state.value = {
      ...state.value,
      pools: [pool, ...state.value.pools],
      presence: nextPresence,
    };
    if (authed.value) {
      void apiPost("/api/spaces/create", {
        shortId: id,
        name: cleanName,
        category: input.category,
        blurb: pool.blurb,
        anonToken: getAnonToken() || undefined,
        offer: input.offer ?? null,
      })
        .then(() => {
          pushCheckinHeartbeat(nextPresence, false);
        })
        .catch(() => {});
    }
    return pool;
  };

  const updatePoolOffer = (poolId: string, offer: PoolOffer | undefined) => {
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) => (p.id === poolId ? { ...p, offer } : p)),
    };
    if (authed.value) {
      void apiPost("/api/spaces/offer", {
        shortId: poolId,
        offer: offer
          ? {
              title: offer.title,
              discountLabel: offer.discountLabel,
              code: offer.code,
              terms: offer.terms,
              active: offer.active,
            }
          : null,
        anonToken: getAnonToken() || undefined,
      }).catch(() => {});
    }
  };

  const redeemMatchOffer = (poolId: string, contextId: string): boolean => {
    const key = `${poolId}:${contextId}`;
    const s = state.value;
    const keys = s.redeemedOfferKeys ?? [];
    if (keys.includes(key)) return false;
    const targetPool = s.pools.find((p) => p.id === poolId);
    if (!targetPool?.offer || !targetPool.offer.active) return false;

    state.value = {
      ...s,
      redeemedOfferKeys: [...keys, key],
      pools: s.pools.map((p) =>
        p.id === poolId && p.offer
          ? { ...p, offer: { ...p.offer, redemptions: p.offer.redemptions + 1 } }
          : p,
      ),
    };

    if (authed.value) {
      void apiPost<{ ok: boolean; redemptions: number }>("/api/spaces/redeem", {
        shortId: poolId,
        contextKey: contextId,
        anonToken: getAnonToken() || undefined,
      })
        .then((res) => {
          if (res?.ok && res.redemptions > 0) {
            state.value = {
              ...state.value,
              pools: state.value.pools.map((p) =>
                p.id === poolId && p.offer
                  ? {
                      ...p,
                      offer: {
                        ...p.offer,
                        redemptions: Math.max(p.offer.redemptions, res.redemptions),
                      },
                    }
                  : p,
              ),
            };
          }
        })
        .catch(() => {});
    }

    return true;
  };

  const togglePoolActive = (poolId: string) => {
    if (poolId === "open") return;
    let nextActive = true;
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) => {
        if (p.id !== poolId) return p;
        nextActive = !p.active;
        return { ...p, active: nextActive, ...(nextActive ? {} : { remoteVisitors: 0 }) };
      }),
    };
    if (authed.value) {
      void apiPost("/api/spaces/toggle", {
        shortId: poolId,
        active: nextActive,
        anonToken: getAnonToken() || undefined,
      }).catch(() => {});
    }
  };

  const deletePool = async (poolId: string): Promise<{ checkedOutCount: number }> => {
    if (poolId === "open") return { checkedOutCount: 0 };
    const norm = normalizeSpaceLists(state.value.presence);
    const nextJoined = norm.joinedSpaceIds.filter((id) => id !== poolId);
    const nextActive = norm.activeSpaceIds.filter((id) => id !== poolId);
    state.value = {
      ...state.value,
      pools: state.value.pools.filter((p) => p.id !== poolId),
      removedSpaces: (state.value.removedSpaces ?? []).filter((r) => r.id !== poolId),
      presence: {
        ...state.value.presence,
        joinedSpaceIds: nextJoined.length > 0 ? nextJoined : ["open"],
        activeSpaceIds: nextActive,
        pool: nextActive[0] ?? "open",
        checkedInAt: Date.now(),
      },
    };
    if (authed.value) {
      try {
        const res = await apiPost<{ ok: boolean; checkedOutCount?: number }>("/api/spaces/delete", {
          shortId: poolId,
          anonToken: getAnonToken() || undefined,
        });
        return { checkedOutCount: res?.checkedOutCount ?? 0 };
      } catch {
        /* ignore */
      }
    }
    return { checkedOutCount: 0 };
  };

  const joinSpacePool = (
    poolId: string,
    meta?: {
      name?: string;
      category?: PoolCategory;
      blurb?: string;
      hostedByMe?: boolean;
      active?: boolean;
      liveVisitors?: number;
      offer?: Omit<PoolOffer, "redemptions"> | PoolOffer;
    },
  ): MatchPool => {
    const cleanId = poolId.trim();
    const fallbackName = meta?.name?.trim() || formatFallbackSpaceName(cleanId);
    const offerObj = meta?.offer
      ? {
          ...meta.offer,
          redemptions: "redemptions" in meta.offer ? meta.offer.redemptions : 0,
        }
      : undefined;

    const existing = state.value.pools.find((p) => p.id === cleanId);
    const joined: MatchPool = existing
      ? {
          ...existing,
          ...(meta?.name ? { name: meta.name } : {}),
          ...(meta?.category ? { category: meta.category } : {}),
          ...(meta?.blurb ? { blurb: meta.blurb } : {}),
          ...(meta?.hostedByMe !== undefined ? { hostedByMe: meta.hostedByMe } : {}),
          ...(meta?.active !== undefined ? { active: meta.active } : {}),
          ...(meta?.liveVisitors !== undefined ? { remoteVisitors: meta.liveVisitors } : {}),
          ...(offerObj ? { offer: offerObj } : {}),
        }
      : {
          id: cleanId,
          name: fallbackName,
          kind: "space",
          category: meta?.category ?? "other",
          blurb: meta?.blurb || "Hosted space · checked in via QR or invite code.",
          hostedByMe: meta?.hostedByMe ?? false,
          active: meta?.active ?? true,
          createdAt: Date.now(),
          ...(meta?.liveVisitors !== undefined ? { remoteVisitors: meta.liveVisitors } : {}),
          ...(offerObj ? { offer: offerObj } : {}),
        };

    const norm = normalizeSpaceLists(state.value.presence);
    const nextJoined = Array.from(new Set([...norm.joinedSpaceIds, cleanId]));
    const nextActive = Array.from(new Set([...norm.activeSpaceIds, cleanId]));

    const nextPresence: PresenceSetup = {
      ...state.value.presence,
      joinedSpaceIds: nextJoined,
      activeSpaceIds: nextActive,
      pool: cleanId,
      checkedInAt: Date.now(),
    };

    const nextPools = existing
      ? state.value.pools.map((p) => (p.id === cleanId ? joined : p))
      : [joined, ...state.value.pools];

    state.value = {
      ...state.value,
      pools: nextPools,
      removedSpaces: (state.value.removedSpaces ?? []).filter((r) => r.id !== cleanId),
      presence: nextPresence,
    };

    if (authed.value) {
      pushCheckinHeartbeat(nextPresence, false);
    }

    return joined;
  };

  /** Validate a space code against the server before checking in so fake/deleted/paused spaces are rejected cleanly. */
  const lookupSpace = async (poolId: string) => {
    const cleanId = poolId.trim();
    if (!cleanId) return { found: false as const, reason: "not_found" as const };
    return await apiPost<
      | { found: false; reason: "not_found" | "expired" | "reserved" }
      | {
          found: true;
          pool: {
            id: string;
            name: string;
            category: PoolCategory;
            blurb: string;
            hostedByMe: boolean;
            active: boolean;
            createdAt: number;
            liveVisitors: number;
            offer?: PoolOffer;
          };
        }
    >("/api/spaces/lookup", {
      shortId: cleanId,
      anonToken: getAnonToken() || undefined,
    });
  };

  const lookupAndJoinSpace = async (
    poolId: string,
  ): Promise<
    | { ok: true; pool: MatchPool }
    | { ok: false; reason: "not_found" | "expired" | "paused" | "reserved" | "error"; poolName?: string }
  > => {
    try {
      const res = await lookupSpace(poolId);
      if (!res.found) {
        return { ok: false, reason: res.reason };
      }
      if (!res.pool.active) {
        return { ok: false, reason: "paused", poolName: res.pool.name };
      }
      const joined = joinSpacePool(res.pool.id, {
        name: res.pool.name,
        category: res.pool.category,
        blurb: res.pool.blurb,
        hostedByMe: res.pool.hostedByMe,
        active: res.pool.active,
        liveVisitors: res.pool.liveVisitors,
        offer: res.pool.offer,
      });
      return { ok: true, pool: joined };
    } catch {
      return { ok: false, reason: "error" };
    }
  };

  return {
    state,
    loaded,
    hydrateAndStartSync,
    joinedSpaceIds,
    activeSpaceIds,
    removedSpaces,
    dismissRemovedSpace,
    markSpacesRemoved,
    markSpacesHostPaused,
    isSpaceJoined,
    isSpaceActive,
    setSpaceActive,
    leaveSpace,
    remoteBalance,
    remotePhotoUrl,
    remoteAvatarMode,
    setRemoteBalance,
    setRemoteAvatar,
    syncAccountBalance,
    syncPools,
    hiBalance,
    dmBalance,
    activeMatches,
    activeMatchCount,
    pendingMatches,
    peer,
    setTheme,
    completeOnboarding,
    setIdentity,
    setPresence,
    sendHi,
    sendMessageRequest,
    passPeer,
    closeMatch,
    isBlocked,
    blockTarget,
    unblockTarget,
    reportTarget,
    poolLiveCount,
    createPool,
    updatePoolOffer,
    redeemMatchOffer,
    togglePoolActive,
    deletePool,
    joinSpacePool,
    lookupSpace,
    lookupAndJoinSpace,
  };
}

export { HI_ALLOWANCE, DM_ALLOWANCE, MAX_ACTIVE_MATCHES, HI_REFUND_MS, DM_REFUND_MS, MATCH_EXPIRY_MS };
