import { readSavedTheme } from "~/utils/theme";
import { LEGACY_SAMPLE_POOL_IDS, OPEN_POOL, createInitialState } from "~~/shared/matchbox/seed";
import {
  MATCH_EXPIRY_MS,
  MAX_ACTIVE_MATCHES,
  roundCoarseCoord,
  WAVE_REFUND_MS,
  type AppState,
  type PresenceSetup,
  type WaveRecord,
} from "~~/shared/matchbox/types";

export const MATCHBOX_STORAGE_KEY = "matchbox.state.v2";
export const MATCHBOX_LEGACY_STORAGE_KEY = "matchbox.state.v1";

export function makeRecordUid(prefix: string): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}

export function formatFallbackSpaceName(id: string): string {
  return (
    id
      .replace(/-[a-z0-9]{4}$/i, "")
      .replace(/-/g, " ")
      .replace(/\b\w/g, (c) => c.toUpperCase()) || "Hosted Space"
  );
}

export function normalizeSpaceLists(presence: PresenceSetup): {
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
    presence.activeSpaceIds !== undefined ? presence.activeSpaceIds : [presence.pool || "open"];
  const activeSpaceIds = Array.from(
    new Set(baseActive.filter((id) => joinedSpaceIds.includes(id))),
  );
  const pool = activeSpaceIds[0] ?? presence.pool ?? "open";
  return { joinedSpaceIds, activeSpaceIds, pool };
}

export function reconcileAppState(state: AppState, now = Date.now()): AppState {
  let changed = false;
  const waves = (state.waves ?? []).map((w) => {
    if (w.status === "sent" && now - w.sentAt > WAVE_REFUND_MS) {
      changed = true;
      return { ...w, status: "refunded" as const };
    }
    return w;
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
  return { ...state, waves, matches: promotedMatches };
}

export function hydrateMatchboxState(): AppState | null {
  try {
    const raw = localStorage.getItem(MATCHBOX_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as AppState & {
        his?: Array<Omit<WaveRecord, "kind"> & { kind?: string }>;
      };
      if (parsed?.version === 1) {
        const migratedWaves: WaveRecord[] = Array.isArray(parsed.waves)
          ? parsed.waves
          : Array.isArray(parsed.his)
            ? parsed.his.map((h) => ({
                ...h,
                kind: h.kind === "request" ? "request" : "wave",
              }))
            : [];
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

        return reconcileAppState({
          ...parsed,
          theme: preferredTheme,
          waves: migratedWaves,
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
      const legacyRaw = localStorage.getItem(MATCHBOX_LEGACY_STORAGE_KEY);
      if (legacyRaw) {
        const legacy = JSON.parse(legacyRaw) as AppState;
        localStorage.removeItem(MATCHBOX_LEGACY_STORAGE_KEY);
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
          return {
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
      }
    }
  } catch {
    /* ignore corrupt storage */
  }
  return null;
}

export function persistMatchboxState(val: AppState): void {
  try {
    localStorage.setItem(MATCHBOX_STORAGE_KEY, JSON.stringify(val));
  } catch {
    /* ignore */
  }
}
