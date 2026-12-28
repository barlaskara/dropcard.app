import type { ComputedRef, Ref } from "vue";
import { toast } from "vue-sonner";
import { apiClient } from "~/adapters/web/apiClient";
import { TTL_SPACES_SNAPSHOT_MS } from "~/config/cacheTtls";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { dedupeInflight, readViewCache, writeViewCache } from "~/utils/view-cache";
import { OPEN_POOL } from "~~/shared/matchbox/seed";
import {
  DEFAULT_CHECKIN_TTL_MINUTES,
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  roundCoarseCoord,
  type AppState,
  type GenderOption,
  type MatchPool,
  type PoolCategory,
  type PoolOffer,
  type PresenceSetup,
  type RadarBalance,
  type RemovedSpaceNotice,
} from "~~/shared/matchbox/types";
import { formatFallbackSpaceName, normalizeSpaceLists } from "./storage";

export interface SpaceActionsDeps {
  state: Ref<AppState>;
  authed: Ref<boolean>;
  radarSpacesEnabled: ComputedRef<boolean>;
  radarOptedIn: ComputedRef<boolean>;
  remoteBalance: Ref<RadarBalance | null>;
  pausedAwaySpaceIds: Ref<string[]>;
  joinedSpaceIds: ComputedRef<string[]>;
  activeSpaceIds: ComputedRef<string[]>;
  isSpaceActive: (poolId: string) => boolean;
}

const POOLS_SYNCED_CACHE_KEY = "spaces:snapshot:synced";

function areOffersEqual(a: PoolOffer | undefined, b: PoolOffer | undefined): boolean {
  if (a === b) return true;
  if (!a || !b) return false;
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.discountLabel === b.discountLabel &&
    a.code === b.code &&
    a.terms === b.terms &&
    a.active === b.active &&
    a.triggerType === b.triggerType &&
    a.maxRedemptions === b.maxRedemptions &&
    a.expiresAt === b.expiresAt &&
    a.redemptions === b.redemptions
  );
}

function areOfferListsEqual(a: PoolOffer[] | undefined, b: PoolOffer[] | undefined): boolean {
  if (a === b) return true;
  if (!a || !b || a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (!areOffersEqual(a[i], b[i])) return false;
  }
  return true;
}

function arePoolsEqual(a: MatchPool[], b: MatchPool[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    const x = a[i]!;
    const y = b[i]!;
    if (
      x.id !== y.id ||
      x.name !== y.name ||
      x.kind !== y.kind ||
      x.category !== y.category ||
      x.blurb !== y.blurb ||
      x.hostedByMe !== y.hostedByMe ||
      x.active !== y.active ||
      x.createdAt !== y.createdAt ||
      x.remoteVisitors !== y.remoteVisitors ||
      x.lat !== y.lat ||
      x.lng !== y.lng ||
      x.radiusM !== y.radiusM ||
      x.discoverableOnMap !== y.discoverableOnMap ||
      x.requirePreapproval !== y.requirePreapproval ||
      x.feedPaused !== y.feedPaused ||
      x.checkinTtlMinutes !== y.checkinTtlMinutes ||
      x.endsAt !== y.endsAt ||
      !areOffersEqual(x.offer, y.offer) ||
      !areOfferListsEqual(x.offers, y.offers)
    ) {
      return false;
    }
  }
  return true;
}

export function useSpaceActions(deps: SpaceActionsDeps) {
  const {
    state,
    authed,
    radarSpacesEnabled,
    radarOptedIn,
    remoteBalance,
    pausedAwaySpaceIds,
    joinedSpaceIds,
    isSpaceActive,
  } = deps;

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

  const syncPools = async (options?: { force?: boolean }) => {
    if (!authed.value || !radarSpacesEnabled.value || !radarOptedIn.value) return;
    if (!options?.force && state.value.pools.length > 0) {
      const marker = readViewCache<boolean>(POOLS_SYNCED_CACHE_KEY, TTL_SPACES_SNAPSHOT_MS);
      if (marker?.fresh) {
        return;
      }
    }

    const run = async () => {
      try {
        const currentJoinedNonOpen = joinedSpaceIds.value.filter((id) => id !== "open");
        const res = await apiClient.radar.snapshot({
          joinedShortIds: currentJoinedNonOpen,
        });
        if (!res) return;

        writeViewCache(POOLS_SYNCED_CACHE_KEY, true);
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
            lat: remote.lat ?? existing?.lat ?? null,
            lng: remote.lng ?? existing?.lng ?? null,
            radiusM: remote.radiusM ?? existing?.radiusM ?? 300,
            discoverableOnMap: remote.discoverableOnMap ?? existing?.discoverableOnMap ?? true,
            requirePreapproval: remote.requirePreapproval ?? existing?.requirePreapproval ?? false,
            feedPaused: remote.feedPaused ?? existing?.feedPaused ?? false,
            checkinTtlMinutes:
              remote.checkinTtlMinutes ?? existing?.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
            endsAt: remote.endsAt ?? existing?.endsAt ?? null,
            offers: remote.offers ?? existing?.offers,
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

        if (!arePoolsEqual(s.pools, nextPools)) {
          state.value = { ...s, pools: nextPools };
        }

        if (res.missingShortIds && res.missingShortIds.length > 0) {
          markSpacesRemoved(res.missingShortIds, true);
        }
      } catch {
        /* ignore offline / mock errors */
      }
    };

    if (options?.force) {
      await run();
    } else {
      await dedupeInflight("matchbox:syncPools", run);
    }
  };

  const pushCheckinHeartbeat = (merged: PresenceSetup, clearLoc = false) => {
    if (!authed.value || !radarSpacesEnabled.value || !radarOptedIn.value) return;
    const norm = normalizeSpaceLists(merged);
    const loc = merged.location;
    const filters = merged.filters;

    void apiClient.radar
      .checkin({
        shortIds: norm.activeSpaceIds,
        joinedSpaceIds: norm.joinedSpaceIds,
        activeSpaceIds: norm.activeSpaceIds,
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
        if (res?.spaceStatuses) {
          const paused: string[] = [];
          for (const [sid, status] of Object.entries(res.spaceStatuses)) {
            if (status === "paused_away") paused.push(sid);
          }
          pausedAwaySpaceIds.value = paused;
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
        const res = await apiClient.radar.checkout({
          shortId: poolId,
          leave: false,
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
    const nextPools = state.value.pools.filter((p) => p.id !== poolId || Boolean(p.hostedByMe));
    state.value = {
      ...state.value,
      pools: nextPools,
      presence: merged,
    };

    if (!authed.value) return;
    try {
      const res = await apiClient.radar.checkout({
        shortId: poolId,
        leave: true,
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

  const poolLiveCount = (poolId: string) => {
    const poolRecord = state.value.pools.find((p) => p.id === poolId);
    if (poolId === "open") {
      const hasGps = Boolean(state.value.presence.location);
      const localSelf = isSpaceActive("open") && hasGps ? 1 : 0;
      const remoteCount = poolRecord?.remoteVisitors ?? 0;
      return Math.max(localSelf, remoteCount);
    }
    if (poolRecord && !poolRecord.active) return 0;
    const localSelf = isSpaceActive(poolId) ? 1 : 0;
    const remoteCount = poolRecord?.remoteVisitors ?? 0;
    return Math.max(localSelf, remoteCount);
  };

  const createPool = async (input: {
    name: string;
    category: PoolCategory;
    blurb?: string;
    lat?: number | null;
    lng?: number | null;
    radiusM?: number;
    discoverableOnMap?: boolean;
    requirePreapproval?: boolean;
    checkinTtlMinutes?: number;
    endsAt?: string | null;
    offer?: Omit<PoolOffer, "redemptions">;
  }): Promise<MatchPool | null> => {
    const cleanName = input.name.trim() || "Untitled Space";
    const blurb =
      input.blurb?.trim() ||
      "Hosted space · scan the printed table QR on-site to check in.";

    if (authed.value) {
      try {
        const res = await apiClient.radar.create({
          name: cleanName,
          category: input.category,
          blurb,
          lat: input.lat ?? null,
          lng: input.lng ?? null,
          radiusM: input.radiusM ?? 300,
          discoverableOnMap: input.discoverableOnMap ?? true,
          requirePreapproval: input.requirePreapproval ?? false,
          checkinTtlMinutes: input.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
          endsAt: input.endsAt ?? null,
          offer: input.offer ?? null,
        });
        if (!res?.pool) {
          toast.error("Could not create Space right now.");
          return null;
        }
        const remote = res.pool;
        const created: MatchPool = {
          id: remote.id,
          name: remote.name,
          kind: "space",
          category: (remote.category as PoolCategory) ?? input.category,
          blurb: remote.blurb || blurb,
          hostedByMe: true,
          active: remote.active,
          createdAt: remote.createdAt,
          lat: remote.lat ?? input.lat ?? null,
          lng: remote.lng ?? input.lng ?? null,
          radiusM: remote.radiusM ?? input.radiusM ?? 300,
          discoverableOnMap: remote.discoverableOnMap ?? input.discoverableOnMap ?? true,
          requirePreapproval: remote.requirePreapproval ?? input.requirePreapproval ?? false,
          feedPaused: remote.feedPaused ?? false,
          checkinTtlMinutes:
            remote.checkinTtlMinutes ?? input.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
          endsAt: remote.endsAt ?? input.endsAt ?? null,
          ...(remote.offers ? { offers: remote.offers } : {}),
          ...(remote.offer ? { offer: remote.offer } : {}),
        };
        const norm = normalizeSpaceLists(state.value.presence);
        const nextJoined = Array.from(new Set([...norm.joinedSpaceIds, created.id]));
        const nextActive = Array.from(new Set([...norm.activeSpaceIds, created.id]));
        const nextPresence: PresenceSetup = {
          ...state.value.presence,
          joinedSpaceIds: nextJoined,
          activeSpaceIds: nextActive,
          pool: nextActive[0] ?? created.id,
          checkedInAt: Date.now(),
        };
        state.value = {
          ...state.value,
          pools: [created, ...state.value.pools.filter((p) => p.id !== created.id)],
          presence: nextPresence,
        };
        pushCheckinHeartbeat(nextPresence, false);
        return created;
      } catch (err) {
        toast.error(sanitizeErrorMessage(err, "Could not create Space right now."));
        return null;
      }
    }

    const slug = cleanName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-+|-+$/g, "")
      .slice(0, 20);
    const id = `${slug || "space"}-${crypto.randomUUID().slice(0, 4)}`;
    const pool: MatchPool = {
      id,
      name: cleanName,
      kind: "space",
      category: input.category,
      blurb,
      hostedByMe: true,
      active: true,
      createdAt: Date.now(),
      lat: input.lat ?? null,
      lng: input.lng ?? null,
      radiusM: input.radiusM ?? 300,
      discoverableOnMap: input.discoverableOnMap ?? true,
      requirePreapproval: input.requirePreapproval ?? false,
      feedPaused: false,
      checkinTtlMinutes: input.checkinTtlMinutes ?? DEFAULT_CHECKIN_TTL_MINUTES,
      endsAt: input.endsAt ?? null,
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
    return pool;
  };

  const clearSpace = async (
    poolId: string,
    clearPosts = false,
  ): Promise<{ clearedCheckins: number; clearedPosts: number }> => {
    const res = await apiClient.radar.clear({ shortId: poolId, clearPosts });
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) => (p.id === poolId ? { ...p, remoteVisitors: 0 } : p)),
    };
    return { clearedCheckins: res.clearedCheckins, clearedPosts: res.clearedPosts };
  };

  const updateSpaceSettings = async (
    poolId: string,
    patch: {
      discoverableOnMap?: boolean;
      requirePreapproval?: boolean;
      feedPaused?: boolean;
      checkinTtlMinutes?: number;
      endsAt?: string | null;
    },
  ) => {
    const res = await apiClient.radar.updateSettings({ shortId: poolId, ...patch });
    if (res?.pool) {
      state.value = {
        ...state.value,
        pools: state.value.pools.map((p) =>
          p.id === poolId
            ? {
                ...p,
                discoverableOnMap: res.pool.discoverableOnMap,
                requirePreapproval: res.pool.requirePreapproval,
                feedPaused: res.pool.feedPaused,
                checkinTtlMinutes: res.pool.checkinTtlMinutes,
                endsAt: res.pool.endsAt,
              }
            : p,
        ),
      };
    }
    return res.pool;
  };

  const upsertPoolOfferItem = async (
    poolId: string,
    offer: Omit<PoolOffer, "redemptions">,
  ): Promise<PoolOffer | null> => {
    const res = await apiClient.radar.upsertOffer({
      shortId: poolId,
      offer: {
        ...(offer.id ? { id: offer.id } : {}),
        title: offer.title,
        discountLabel: offer.discountLabel,
        code: offer.code,
        terms: offer.terms,
        active: offer.active,
        triggerType: offer.triggerType ?? "pair_match",
        maxRedemptions: offer.maxRedemptions ?? null,
        expiresAt: offer.expiresAt ?? null,
      },
    });
    if (res?.offer) {
      state.value = {
        ...state.value,
        pools: state.value.pools.map((p) => {
          if (p.id !== poolId) return p;
          const prev = p.offers ?? (p.offer ? [p.offer] : []);
          const nextOffers = prev.some((o) => o.id && o.id === res.offer.id)
            ? prev.map((o) => (o.id === res.offer.id ? res.offer : o))
            : [...prev, res.offer];
          return {
            ...p,
            offers: nextOffers,
            offer: nextOffers.find((o) => o.active) ?? nextOffers[0],
          };
        }),
      };
      return res.offer;
    }
    return null;
  };

  const deletePoolOfferItem = async (poolId: string, offerId: string): Promise<void> => {
    await apiClient.radar.deleteOffer({ shortId: poolId, offerId });
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) => {
        if (p.id !== poolId) return p;
        const nextOffers = (p.offers ?? []).filter((o) => o.id !== offerId);
        return {
          ...p,
          offers: nextOffers,
          offer: nextOffers.find((o) => o.active) ?? nextOffers[0],
        };
      }),
    };
  };

  const updatePoolOffer = async (poolId: string, offer: PoolOffer | undefined): Promise<boolean> => {
    const prevPool = state.value.pools.find((p) => p.id === poolId);
    const prevOffer = prevPool?.offer;
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) => (p.id === poolId ? { ...p, offer } : p)),
    };
    if (!authed.value) return true;
    try {
      await apiClient.radar.offer({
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
      });
      return true;
    } catch (err) {
      state.value = {
        ...state.value,
        pools: state.value.pools.map((p) => (p.id === poolId ? { ...p, offer: prevOffer } : p)),
      };
      toast.error(sanitizeErrorMessage(err, "Could not update Space offer."));
      return false;
    }
  };

  const redeemMatchOffer = async (poolId: string, contextId: string): Promise<boolean> => {
    const key = `${poolId}:${contextId}`;
    const s = state.value;
    const prevKeys = s.redeemedOfferKeys ?? [];
    if (prevKeys.includes(key)) return false;
    const targetPool = s.pools.find((p) => p.id === poolId);
    if (!targetPool?.offer || !targetPool.offer.active) return false;
    const prevRedemptions = targetPool.offer.redemptions;

    state.value = {
      ...s,
      redeemedOfferKeys: [...prevKeys, key],
      pools: s.pools.map((p) =>
        p.id === poolId && p.offer
          ? { ...p, offer: { ...p.offer, redemptions: p.offer.redemptions + 1 } }
          : p,
      ),
    };

    if (!authed.value) return true;

    try {
      const res = await apiClient.radar.redeem({
        shortId: poolId,
        contextKey: contextId,
      });
      if (!res?.ok) {
        state.value = {
          ...state.value,
          redeemedOfferKeys: (state.value.redeemedOfferKeys ?? []).filter((k) => k !== key),
          pools: state.value.pools.map((p) =>
            p.id === poolId && p.offer
              ? { ...p, offer: { ...p.offer, redemptions: prevRedemptions } }
              : p,
          ),
        };
        toast.error("Could not redeem perk right now.");
        return false;
      }
      if (res.redemptions > 0) {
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
      return true;
    } catch (err) {
      state.value = {
        ...state.value,
        redeemedOfferKeys: (state.value.redeemedOfferKeys ?? []).filter((k) => k !== key),
        pools: state.value.pools.map((p) =>
          p.id === poolId && p.offer
            ? { ...p, offer: { ...p.offer, redemptions: prevRedemptions } }
            : p,
        ),
      };
      toast.error(sanitizeErrorMessage(err, "Could not redeem perk right now."));
      return false;
    }
  };

  const togglePoolActive = async (poolId: string): Promise<boolean> => {
    if (poolId === "open") return false;
    const prevPool = state.value.pools.find((p) => p.id === poolId);
    if (!prevPool) return false;
    const nextActive = !prevPool.active;
    state.value = {
      ...state.value,
      pools: state.value.pools.map((p) =>
        p.id !== poolId
          ? p
          : { ...p, active: nextActive, ...(nextActive ? {} : { remoteVisitors: 0 }) },
      ),
    };
    if (!authed.value) return true;
    try {
      await apiClient.radar.toggle({
        shortId: poolId,
        active: nextActive,
      });
      return true;
    } catch (err) {
      state.value = {
        ...state.value,
        pools: state.value.pools.map((p) => (p.id === poolId ? prevPool : p)),
      };
      toast.error(sanitizeErrorMessage(err, "Could not update Space status."));
      return false;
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
        const res = await apiClient.radar.delete({
          shortId: poolId,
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

  const lookupSpace = async (poolId: string) => {
    const cleanId = poolId.trim();
    if (!cleanId) return { found: false as const, reason: "not_found" as const };
    const res = await apiClient.radar.lookup({
      shortId: cleanId,
    });
    if (!res.found) return res;
    return {
      found: true as const,
      pool: {
        ...res.pool,
        category: (res.pool.category || "other") as PoolCategory,
        liveVisitors: res.pool.liveVisitors ?? 0,
      },
    };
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

  const joinAndVerifySpace = async (
    poolId: string,
    coords: { lat: number; lng: number; accuracyM?: number },
    meta?: {
      name?: string;
      category?: PoolCategory;
      blurb?: string;
      hostedByMe?: boolean;
      active?: boolean;
      liveVisitors?: number;
      offer?: Omit<PoolOffer, "redemptions"> | PoolOffer;
      offers?: PoolOffer[];
    },
  ): Promise<
    | { ok: true; pool: MatchPool }
    | { ok: false; reason: "outside_radius" | "requires_qr" | "expired" | "error" }
  > => {
    const cleanId = poolId.trim();
    if (authed.value) {
      const res = await apiClient.radar.checkin({
        shortId: cleanId,
        shortIds: Array.from(new Set([...normalizeSpaceLists(state.value.presence).activeSpaceIds, cleanId])),
        joinedSpaceIds: Array.from(new Set([...normalizeSpaceLists(state.value.presence).joinedSpaceIds, cleanId])),
        activeSpaceIds: Array.from(new Set([...normalizeSpaceLists(state.value.presence).activeSpaceIds, cleanId])),
        qrJoinShortId: cleanId,
        lat: coords.lat,
        lng: coords.lng,
        ...(coords.accuracyM !== undefined ? { accuracyM: coords.accuracyM } : {}),
      });
      if (res?.balance) remoteBalance.value = res.balance;
      const status = res?.spaceStatuses?.[cleanId];
      if (status === "outside_radius") return { ok: false, reason: "outside_radius" };
      if (status === "requires_qr") return { ok: false, reason: "requires_qr" };
      if (status === "expired") return { ok: false, reason: "expired" };
      pausedAwaySpaceIds.value = pausedAwaySpaceIds.value.filter((id) => id !== cleanId);
    }
    const pool = joinSpacePool(cleanId, meta);
    return { ok: true, pool };
  };

  return {
    markSpacesRemoved,
    markSpacesHostPaused,
    syncPools,
    pushCheckinHeartbeat,
    setPresence,
    setSpaceActive,
    leaveSpace,
    poolLiveCount,
    createPool,
    clearSpace,
    updateSpaceSettings,
    upsertPoolOfferItem,
    deletePoolOfferItem,
    updatePoolOffer,
    redeemMatchOffer,
    togglePoolActive,
    deletePool,
    joinSpacePool,
    joinAndVerifySpace,
    lookupSpace,
    lookupAndJoinSpace,
  };
}
