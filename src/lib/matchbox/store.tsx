import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useServerFn } from "@tanstack/react-start";
import { getAnonToken } from "@/lib/anon";
import {
  checkInHostedPool,
  createHostedPool,
  deleteHostedPool,
  listPoolsSnapshot,
  redeemHostedPoolOffer,
  toggleHostedPoolActive,
  updateHostedPoolOffer,
} from "@/lib/spaces.functions";
import {
  LEGACY_SAMPLE_POOL_IDS,
  OPEN_POOL,
  createInitialState,
} from "./seed";
import {
  HI_ALLOWANCE,
  HI_REFUND_MS,
  MATCH_EXPIRY_MS,
  MAX_ACTIVE_MATCHES,
  type AppState,
  type Identity,
  type MatchPool,
  type MatchRecord,
  type Peer,
  type PoolCategory,
  type PoolOffer,
  type PresenceSetup,
  type ReportRecord,
  type ReportReason,
  type ReportTargetKind,
  type ThemeName,
} from "./types";

const STORAGE_KEY = "matchbox.state.v2";
const LEGACY_STORAGE_KEY = "matchbox.state.v1";

function uid(prefix: string) {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

/** Apply all time-based transitions: Hi refunds, match expiry, drop self-destruct. */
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

export interface StoreValue {
  state: AppState;
  hiBalance: number;
  activeMatches: MatchRecord[];
  pendingMatches: MatchRecord[];
  peer: (id: string) => Peer | undefined;
  setTheme: (t: ThemeName) => void;
  completeOnboarding: (identity: Identity) => void;
  setIdentity: (patch: Partial<Identity>) => void;
  setPresence: (patch: Partial<PresenceSetup>) => void;
  sendHi: (peerId: string) => { result: "mutual" | "pending" | "sent" | "no-balance" };
  sendMessageRequest: (peerId: string, note: string) => { result: "sent" | "no-balance" };
  passPeer: (peerId: string) => void;
  closeMatch: (matchId: string) => void;
  isBlocked: (id: string) => boolean;
  blockTarget: (id: string, kind: ReportTargetKind) => void;
  unblockTarget: (id: string) => void;
  reportTarget: (input: {
    targetId: string;
    targetKind: ReportTargetKind;
    reason: ReportReason;
    note?: string | undefined;
    blocked: boolean;
  }) => void;
  poolLiveCount: (poolId: string) => number;
  createPool: (input: {
    name: string;
    category: PoolCategory;
    blurb?: string;
    offer?: Omit<PoolOffer, "redemptions"> | undefined;
  }) => MatchPool;
  updatePoolOffer: (poolId: string, offer: PoolOffer | undefined) => void;
  redeemMatchOffer: (poolId: string, contextId: string) => boolean;
  togglePoolActive: (poolId: string) => void;
  deletePool: (poolId: string) => void;
  joinSpacePool: (
    poolId: string,
    meta?: {
      name?: string;
      category?: PoolCategory;
      offer?: Omit<PoolOffer, "redemptions">;
    },
  ) => MatchPool;
  loaded: boolean;
}

const StoreContext = createContext<StoreValue | null>(null);

export function MatchboxProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AppState>(() => createInitialState());
  const [loaded, setLoaded] = useState(false);

  // Hydrate from device storage only after mount (SSR-safe).
  useEffect(() => {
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

          setState(
            reconcile({
              ...parsed,
              blocked: parsed.blocked ?? [],
              reports: parsed.reports ?? [],
              redeemedOfferKeys: parsed.redeemedOfferKeys ?? [],
              pools,
              peers: (parsed.peers ?? []).filter((p) => !LEGACY_SAMPLE_POOL_IDS.has(p.pool)),
            }),
          );
        }
      } else {
        // Migrate identity/theme/user-created pools from v1 storage without importing old demo samples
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
            setState({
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
            });
          }
          localStorage.removeItem(LEGACY_STORAGE_KEY);
        }
      }
    } catch {
      /* ignore corrupt storage */
    }
    setLoaded(true);
  }, []);

  useEffect(() => {
    if (!loaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      /* storage full or blocked */
    }
  }, [state, loaded]);

  const listPoolsFn = useServerFn(listPoolsSnapshot);
  const createPoolFn = useServerFn(createHostedPool);
  const updateOfferFn = useServerFn(updateHostedPoolOffer);
  const togglePoolFn = useServerFn(toggleHostedPoolActive);
  const deletePoolFn = useServerFn(deleteHostedPool);
  const checkInPoolFn = useServerFn(checkInHostedPool);
  const redeemOfferFn = useServerFn(redeemHostedPoolOffer);

  // Sync pools, live visitor counts, and coupon redemptions from Supabase backend
  useEffect(() => {
    if (!loaded) return;
    let alive = true;

    const syncPools = async () => {
      try {
        const res = await listPoolsFn({ data: { anonToken: getAnonToken() || undefined } });
        if (!alive || !res?.pools?.length) return;
        setState((s) => {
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
          return { ...s, pools: Array.from(byId.values()) };
        });
      } catch {
        /* ignore offline / mock errors */
      }
    };

    void syncPools();
    const timer = setInterval(() => void syncPools(), 30000);
    return () => {
      alive = false;
      clearInterval(timer);
    };
  }, [loaded, listPoolsFn]);

  useEffect(() => {
    if (!loaded) return;
    const t = setInterval(() => setState((s) => reconcile(s)), 15000);
    return () => clearInterval(t);
  }, [loaded]);

  const hiBalance = useMemo(() => {
    const spent = state.his.filter((h) => h.status === "sent" || h.status === "accepted").length;
    return Math.max(0, HI_ALLOWANCE - spent);
  }, [state.his]);

  const activeMatches = useMemo(
    () => state.matches.filter((m) => m.status === "active"),
    [state.matches],
  );
  const pendingMatches = useMemo(
    () => state.matches.filter((m) => m.status === "pending"),
    [state.matches],
  );

  const peer = useCallback((id: string) => state.peers.find((p) => p.id === id), [state.peers]);

  const setTheme = useCallback((theme: ThemeName) => setState((s) => ({ ...s, theme })), []);

  const completeOnboarding = useCallback(
    (identity: Identity) => setState((s) => ({ ...s, identity, onboarded: true })),
    [],
  );

  const setIdentity = useCallback(
    (patch: Partial<Identity>) =>
      setState((s) => (s.identity ? { ...s, identity: { ...s.identity, ...patch } } : s)),
    [],
  );

  const setPresence = useCallback(
    (patch: Partial<PresenceSetup>) => {
      let nextPool = state.presence.pool;
      let nextCaption = state.presence.caption;
      let nextAnonymity = state.presence.anonymity;
      setState((s) => {
        const merged = { ...s.presence, ...patch };
        nextPool = merged.pool;
        nextCaption = merged.caption;
        nextAnonymity = merged.anonymity;
        return { ...s, presence: merged };
      });
      if (
        patch.pool !== undefined ||
        patch.caption !== undefined ||
        patch.anonymity !== undefined ||
        patch.checkedInAt !== undefined
      ) {
        void checkInPoolFn({
          data: {
            shortId: nextPool,
            anonToken: getAnonToken() || undefined,
            caption: nextCaption,
            anonymity: nextAnonymity,
            avatarSeed: state.identity?.avatarSeed || state.identity?.publicKeyHex,
            displayHint: state.identity?.id,
          },
        })
          .then((res) => {
            if (res?.ok) {
              setState((s) => ({
                ...s,
                pools: s.pools.map((p) =>
                  p.id === nextPool ? { ...p, remoteVisitors: res.liveVisitors } : p,
                ),
              }));
            }
          })
          .catch(() => {});
      }
    },
    [checkInPoolFn, state.identity, state.presence.anonymity, state.presence.caption, state.presence.pool],
  );

  const spendHi = (s: AppState) =>
    HI_ALLOWANCE - s.his.filter((h) => h.status === "sent" || h.status === "accepted").length;

  const sendHi = useCallback<StoreValue["sendHi"]>((peerId) => {
    let outcome: ReturnType<StoreValue["sendHi"]>["result"] = "sent";
    setState((s) => {
      if (spendHi(s) <= 0) {
        outcome = "no-balance";
        return s;
      }
      const target = s.peers.find((p) => p.id === peerId);
      const now = Date.now();
      const mutual = !!target?.sentYouHi;
      const activeCount = s.matches.filter((m) => m.status === "active").length;
      outcome = mutual ? (activeCount >= MAX_ACTIVE_MATCHES ? "pending" : "mutual") : "sent";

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

      return { ...s, his, matches };
    });
    return { result: outcome };
  }, []);

  const sendMessageRequest = useCallback<StoreValue["sendMessageRequest"]>((peerId, note) => {
    let outcome: "sent" | "no-balance" = "sent";
    setState((s) => {
      if (spendHi(s) <= 0) {
        outcome = "no-balance";
        return s;
      }
      return {
        ...s,
        his: [
          ...s.his,
          { id: uid("req"), peerId, sentAt: Date.now(), status: "sent" as const, note, kind: "request" as const },
        ],
      };
    });
    return { result: outcome };
  }, []);

  const passPeer = useCallback((peerId: string) => {
    setState((s) => ({
      ...s,
      peers: s.peers.map((p) => (p.id === peerId ? { ...p, presence: "left" as const } : p)),
    }));
  }, []);

  const closeMatch = useCallback((matchId: string) => {
    setState((s) =>
      reconcile({
        ...s,
        matches: s.matches.map((m) => (m.id === matchId ? { ...m, status: "closed" as const } : m)),
      }),
    );
  }, []);

  const isBlocked = useCallback((id: string) => state.blocked.includes(id), [state.blocked]);

  const blockTarget = useCallback<StoreValue["blockTarget"]>((id, kind) => {
    setState((s) => {
      const blocked = s.blocked.includes(id) ? s.blocked : [...s.blocked, id];
      if (kind === "thread") {
        return {
          ...s,
          blocked,
          matches: s.matches.map((m) =>
            m.threadId === id ? { ...m, status: "closed" as const } : m,
          ),
        };
      }
      return {
        ...s,
        blocked,
        peers: s.peers.map((p) => (p.id === id ? { ...p, presence: "left" as const } : p)),
        matches: s.matches.map((m) =>
          m.peerId === id ? { ...m, status: "closed" as const } : m,
        ),
      };
    });
  }, []);

  const unblockTarget = useCallback((id: string) => {
    setState((s) => ({ ...s, blocked: s.blocked.filter((b) => b !== id) }));
  }, []);

  const reportTarget = useCallback<StoreValue["reportTarget"]>((input) => {
    const record: ReportRecord = {
      id: uid("rep"),
      targetId: input.targetId,
      targetKind: input.targetKind,
      reason: input.reason,
      note: input.note,
      at: Date.now(),
      blocked: input.blocked,
    };
    setState((s) => ({ ...s, reports: [record, ...s.reports] }));
  }, []);

  const poolLiveCount = useCallback(
    (poolId: string) => {
      const peerCount = state.peers.filter(
        (p) => p.pool === poolId && p.presence !== "left",
      ).length;
      const poolRecord = state.pools.find((p) => p.id === poolId);
      const localSelf = state.presence.pool === poolId ? 1 : 0;
      const remoteCount = poolRecord?.remoteVisitors ?? 0;
      return peerCount + Math.max(localSelf, remoteCount);
    },
    [state.peers, state.pools, state.presence.pool],
  );

  const createPool = useCallback<StoreValue["createPool"]>(
    (input) => {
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
        ...(input.offer
          ? {
              offer: {
                ...input.offer,
                redemptions: 0,
              },
            }
          : {}),
      };
      setState((s) => ({
        ...s,
        pools: [pool, ...s.pools],
      }));

      void createPoolFn({
        data: {
          shortId: id,
          name: cleanName,
          category: input.category,
          blurb: pool.blurb,
          anonToken: getAnonToken() || undefined,
          offer: input.offer ?? null,
        },
      }).catch(() => {});

      return pool;
    },
    [createPoolFn],
  );

  const updatePoolOffer = useCallback<StoreValue["updatePoolOffer"]>(
    (poolId, offer) => {
      setState((s) => ({
        ...s,
        pools: s.pools.map((p) => (p.id === poolId ? { ...p, offer } : p)),
      }));
      void updateOfferFn({
        data: {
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
        },
      }).catch(() => {});
    },
    [updateOfferFn],
  );

  const redeemMatchOffer = useCallback<StoreValue["redeemMatchOffer"]>(
    (poolId, contextId) => {
      const key = `${poolId}:${contextId}`;
      let redeemedNow = false;
      setState((s) => {
        const keys = s.redeemedOfferKeys ?? [];
        if (keys.includes(key)) return s;
        const targetPool = s.pools.find((p) => p.id === poolId);
        if (!targetPool?.offer || !targetPool.offer.active) return s;
        redeemedNow = true;
        return {
          ...s,
          redeemedOfferKeys: [...keys, key],
          pools: s.pools.map((p) =>
            p.id === poolId && p.offer
              ? { ...p, offer: { ...p.offer, redemptions: p.offer.redemptions + 1 } }
              : p,
          ),
        };
      });

      void redeemOfferFn({
        data: {
          shortId: poolId,
          contextKey: contextId,
          anonToken: getAnonToken() || undefined,
        },
      })
        .then((res) => {
          if (res?.ok && res.redemptions > 0) {
            setState((s) => ({
              ...s,
              pools: s.pools.map((p) =>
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
            }));
          }
        })
        .catch(() => {});

      return redeemedNow;
    },
    [redeemOfferFn],
  );

  const togglePoolActive = useCallback(
    (poolId: string) => {
      if (poolId === "open") return;
      let nextActive = true;
      setState((s) => ({
        ...s,
        pools: s.pools.map((p) => {
          if (p.id !== poolId) return p;
          nextActive = !p.active;
          return { ...p, active: nextActive };
        }),
      }));
      void togglePoolFn({
        data: { shortId: poolId, active: nextActive, anonToken: getAnonToken() || undefined },
      }).catch(() => {});
    },
    [togglePoolFn],
  );

  const deletePool = useCallback(
    (poolId: string) => {
      if (poolId === "open") return;
      setState((s) => ({
        ...s,
        pools: s.pools.filter((p) => p.id !== poolId),
        presence:
          s.presence.pool === poolId
            ? { ...s.presence, pool: "open", checkedInAt: Date.now() }
            : s.presence,
      }));
      void deletePoolFn({
        data: { shortId: poolId, anonToken: getAnonToken() || undefined },
      }).catch(() => {});
    },
    [deletePoolFn],
  );

  const joinSpacePool = useCallback<StoreValue["joinSpacePool"]>(
    (poolId, meta) => {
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

      setState((s) => {
        const existing = s.pools.find((p) => p.id === cleanId);
        if (existing) {
          joined = existing;
          return {
            ...s,
            presence: { ...s.presence, pool: existing.id, checkedInAt: Date.now() },
          };
        }
        return {
          ...s,
          pools: [joined, ...s.pools],
          presence: { ...s.presence, pool: joined.id, checkedInAt: Date.now() },
        };
      });

      void checkInPoolFn({
        data: {
          shortId: cleanId,
          anonToken: getAnonToken() || undefined,
          caption: state.presence.caption,
          anonymity: state.presence.anonymity,
          avatarSeed: state.identity?.avatarSeed || state.identity?.publicKeyHex,
          displayHint: state.identity?.id,
        },
      })
        .then((res) => {
          if (res?.ok) {
            setState((s) => ({
              ...s,
              pools: s.pools.map((p) =>
                p.id === cleanId ? { ...p, remoteVisitors: res.liveVisitors } : p,
              ),
            }));
          }
        })
        .catch(() => {});

      return joined;
    },
    [checkInPoolFn, state.identity, state.presence.anonymity, state.presence.caption],
  );

  const value: StoreValue = {
    state,
    hiBalance,
    activeMatches,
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
    loaded,
  };

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useMatchbox() {
  const ctx = useContext(StoreContext);
  if (!ctx) throw new Error("useMatchbox must be used inside MatchboxProvider");
  return ctx;
}

export { HI_ALLOWANCE, MAX_ACTIVE_MATCHES, HI_REFUND_MS, MATCH_EXPIRY_MS };
