import { computed, watch } from "vue";
import { getAnonToken } from "~/utils/anon";
import { apiPost } from "~/utils/api";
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
        filters?: RadarFilters;
      }>("/api/profile/get", {});
      if (res?.balance) {
        remoteBalance.value = res.balance;
      }
      if (res) {
        remoteAvatarMode.value = res.avatar_mode === "photo" && res.photo_url ? "photo" : "cartoon";
        remotePhotoUrl.value = res.photo_url ?? null;

        // Hydrate synced presence location/radius/filters if local state doesn't have one yet
        const curPresence = state.value.presence;
        const nextPresence: PresenceSetup = {
          ...curPresence,
          ...(res.location && !curPresence.location ? { location: res.location } : {}),
          ...(res.radiusKm && !curPresence.radiusKm ? { radiusKm: res.radiusKm } : {}),
          ...(res.filters && !curPresence.filters ? { filters: res.filters } : {}),
        };
        if (nextPresence !== curPresence) {
          state.value = { ...state.value, presence: nextPresence };
        }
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
      }>("/api/spaces/snapshot", { anonToken: getAnonToken() || undefined });
      if (!res?.pools?.length) return;
      const s = state.value;
      const byId = new Map(s.pools.map((p) => [p.id, p]));
      for (const remote of res.pools) {
        const existing = byId.get(remote.id);
        if (remote.id === "open") {
          if (existing) {
            byId.set("open", { ...existing, remoteVisitors: remote.liveVisitors });
          }
          continue;
        }
        const merged: MatchPool = {
          id: remote.id,
          name: remote.name,
          kind: "space",
          category: (remote.category as PoolCategory) ?? existing?.category ?? "other",
          blurb: remote.blurb || existing?.blurb || "",
          hostedByMe: existing?.hostedByMe ?? remote.hostedByMe,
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
            : existing?.offer,
        };
        byId.set(remote.id, merged);
      }
      state.value = { ...s, pools: Array.from(byId.values()) };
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
          state.value = reconcile({
            ...parsed,
            blocked: parsed.blocked ?? [],
            reports: parsed.reports ?? [],
            redeemedOfferKeys: parsed.redeemedOfferKeys ?? [],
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
              ...createInitialState(legacy.theme ?? "night"),
              onboarded: Boolean(legacy.onboarded),
              identity: legacy.identity ?? null,
              blocked: legacy.blocked ?? [],
              reports: legacy.reports ?? [],
              redeemedOfferKeys: legacy.redeemedOfferKeys ?? [],
              presence: {
                ...(legacy.presence ?? createInitialState().presence),
                pool: nextPool,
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

  const setPresence = (patch: Partial<PresenceSetup>) => {
    const merged: PresenceSetup = { ...state.value.presence, ...patch };
    state.value = { ...state.value, presence: merged };
    if (
      authed.value &&
      (patch.pool !== undefined ||
        patch.caption !== undefined ||
        patch.anonymity !== undefined ||
        patch.checkedInAt !== undefined ||
        patch.location !== undefined ||
        patch.radiusKm !== undefined ||
        patch.filters !== undefined)
    ) {
      const loc = merged.location;
      const filters = merged.filters;
      void apiPost<{ ok: boolean; liveVisitors: number; balance?: RadarBalance }>("/api/spaces/checkin", {
        shortId: merged.pool,
        anonToken: getAnonToken() || undefined,
        caption: merged.caption,
        anonymity: merged.anonymity,
        avatarSeed: state.value.identity?.avatarSeed || state.value.identity?.publicKeyHex,
        avatarConfig: state.value.identity?.avatarConfig,
        displayHint: state.value.identity?.id,
        ...(loc ? { lat: loc.lat, lng: loc.lng, locationLabel: loc.label } : {}),
        ...(patch.location === null ? { clearLocation: true } : {}),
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
          if (res?.ok) {
            state.value = {
              ...state.value,
              pools: state.value.pools.map((p) =>
                p.id === merged.pool ? { ...p, remoteVisitors: res.liveVisitors } : p,
              ),
            };
          }
        })
        .catch(() => {});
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
    const localSelf = state.value.presence.pool === poolId ? 1 : 0;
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
    state.value = { ...state.value, pools: [pool, ...state.value.pools] };
    if (authed.value) {
      void apiPost("/api/spaces/create", {
        shortId: id,
        name: cleanName,
        category: input.category,
        blurb: pool.blurb,
        anonToken: getAnonToken() || undefined,
        offer: input.offer ?? null,
      }).catch(() => {});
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
        return { ...p, active: nextActive };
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

  const deletePool = (poolId: string) => {
    if (poolId === "open") return;
    state.value = {
      ...state.value,
      pools: state.value.pools.filter((p) => p.id !== poolId),
      presence:
        state.value.presence.pool === poolId
          ? { ...state.value.presence, pool: "open", checkedInAt: Date.now() }
          : state.value.presence,
    };
    if (authed.value) {
      void apiPost("/api/spaces/delete", {
        shortId: poolId,
        anonToken: getAnonToken() || undefined,
      }).catch(() => {});
    }
  };

  const joinSpacePool = (
    poolId: string,
    meta?: {
      name?: string;
      category?: PoolCategory;
      offer?: Omit<PoolOffer, "redemptions">;
    },
  ): MatchPool => {
    const cleanId = poolId.trim();
    const fallbackName =
      meta?.name?.trim() ||
      cleanId
        .replace(/-[a-z0-9]{4}$/i, "")
        .replace(/-/g, " ")
        .replace(/\b\w/g, (c) => c.toUpperCase()) ||
      "Hosted Space";
    let joined: MatchPool = {
      id: cleanId,
      name: fallbackName,
      kind: "space",
      category: meta?.category ?? "other",
      blurb: "Hosted space · checked in via QR or invite code.",
      hostedByMe: false,
      active: true,
      createdAt: Date.now(),
      ...(meta?.offer ? { offer: { ...meta.offer, redemptions: 0 } } : {}),
    };

    const existing = state.value.pools.find((p) => p.id === cleanId);
    if (existing) {
      joined = existing;
      state.value = {
        ...state.value,
        presence: { ...state.value.presence, pool: existing.id, checkedInAt: Date.now() },
      };
    } else {
      state.value = {
        ...state.value,
        pools: [joined, ...state.value.pools],
        presence: { ...state.value.presence, pool: joined.id, checkedInAt: Date.now() },
      };
    }

    if (authed.value) {
      const loc = state.value.presence.location;
      void apiPost<{ ok: boolean; liveVisitors: number; balance?: RadarBalance }>("/api/spaces/checkin", {
        shortId: cleanId,
        anonToken: getAnonToken() || undefined,
        caption: state.value.presence.caption,
        anonymity: state.value.presence.anonymity,
        avatarSeed: state.value.identity?.avatarSeed || state.value.identity?.publicKeyHex,
        avatarConfig: state.value.identity?.avatarConfig,
        displayHint: state.value.identity?.id,
        ...(loc ? { lat: loc.lat, lng: loc.lng, locationLabel: loc.label } : {}),
        radiusKm: state.value.presence.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
      })
        .then((res) => {
          if (res?.balance) remoteBalance.value = res.balance;
          if (res?.ok) {
            state.value = {
              ...state.value,
              pools: state.value.pools.map((p) =>
                p.id === cleanId ? { ...p, remoteVisitors: res.liveVisitors } : p,
              ),
            };
          }
        })
        .catch(() => {});
    }

    return joined;
  };

  return {
    state,
    loaded,
    hydrateAndStartSync,
    remoteBalance,
    remotePhotoUrl,
    remoteAvatarMode,
    setRemoteBalance,
    setRemoteAvatar,
    syncAccountBalance,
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
  };
}

export { HI_ALLOWANCE, DM_ALLOWANCE, MAX_ACTIVE_MATCHES, HI_REFUND_MS, DM_REFUND_MS, MATCH_EXPIRY_MS };
