import { computed } from "vue";
import { useState } from "#imports";
import type { LocationSuggestion } from "@dropnote/contracts";
import { apiClient } from "~/adapters/web/apiClient";
import { getCurrentCoords, type GeoStatus } from "~/composables/useGeolocation";
import { useMatchbox } from "~/composables/useMatchbox";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";
import { roundCoarseCoord } from "~~/shared/matchbox/types";
import {
  formatLocationSourceBadge,
  haversineMeters,
  isLowAccuracyGps,
  type UserLocationSource,
} from "./geo";

export interface UserLocationState {
  lat: number;
  lng: number;
  accuracyM: number | null;
  label: string | null;
  source: UserLocationSource;
  updatedAt: number;
}

const STORAGE_KEY = "dropnote.user_location.v1";
const GPS_DEFAULT_MAX_AGE_MS = 30 * 60 * 1000;

const reverseLabelCache = new Map<string, string>();
let inflightDetect: Promise<UserLocationState | null> | null = null;
let hydratedFromStorage = false;
let activeWatchId: number | null = null;

/**
 * Best-effort reverse geocoding via the typed location service.
 * Never throws; returns null when offline or unresolvable.
 */
export async function reverseGeocodeLabel(lat: number, lng: number): Promise<string | null> {
  const key = `${lat.toFixed(3)},${lng.toFixed(3)}`;
  const cached = reverseLabelCache.get(key);
  if (cached) return cached;

  try {
    const res = await apiClient.location.reverse({ lat, lng });
    const label = res?.label?.trim();
    if (label) {
      reverseLabelCache.set(key, label);
      return label;
    }
    return null;
  } catch {
    return null;
  }
}

function readStoredLocation(): UserLocationState | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<UserLocationState>;
    if (
      typeof parsed.lat !== "number" ||
      typeof parsed.lng !== "number" ||
      !Number.isFinite(parsed.lat) ||
      !Number.isFinite(parsed.lng) ||
      (parsed.source !== "gps" && parsed.source !== "search" && parsed.source !== "map_pin")
    ) {
      return null;
    }
    const updatedAt = typeof parsed.updatedAt === "number" ? parsed.updatedAt : Date.now();
    if (parsed.source === "gps" && Date.now() - updatedAt > GPS_DEFAULT_MAX_AGE_MS) {
      return null;
    }
    return {
      lat: parsed.lat,
      lng: parsed.lng,
      accuracyM:
        typeof parsed.accuracyM === "number" && Number.isFinite(parsed.accuracyM)
          ? parsed.accuracyM
          : null,
      label: typeof parsed.label === "string" && parsed.label.trim() ? parsed.label.trim() : null,
      source: parsed.source,
      updatedAt,
    };
  } catch {
    return null;
  }
}

function writeStoredLocation(loc: UserLocationState | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!loc) {
      window.localStorage.removeItem(STORAGE_KEY);
    } else {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(loc));
    }
  } catch {
    // ignore storage errors
  }
}

export function clearStoredUserLocation(): void {
  hydratedFromStorage = false;
  writeStoredLocation(null);
}

/**
 * Single canonical app-wide location store shared across Radar, Spaces Map,
 * Open Space Feed, AirNotes, Drop AirNote, and optional DropCode/QR prefill.
 */
export function useUserLocation() {
  const location = useState<UserLocationState | null>("dn:user-location", () => null);
  const status = useState<GeoStatus>("dn:user-location-status", () => "idle");
  const error = useState<string | null>("dn:user-location-error", () => null);

  if (!hydratedFromStorage && typeof window !== "undefined") {
    hydratedFromStorage = true;
    const stored = readStoredLocation();
    if (stored) {
      location.value = stored;
      status.value = "ready";
    }
  }

  const coords = computed<{ lat: number; lng: number; accuracyM: number | null } | null>(() =>
    location.value
      ? {
          lat: location.value.lat,
          lng: location.value.lng,
          accuracyM: location.value.accuracyM,
        }
      : null,
  );

  const isLowAccuracy = computed(() =>
    isLowAccuracyGps(location.value?.source, location.value?.accuracyM),
  );

  const sourceBadge = computed(() =>
    location.value
      ? formatLocationSourceBadge(location.value.source, location.value.accuracyM)
      : "Location unset",
  );

  function syncCoarseRadarLocation(next: UserLocationState) {
    try {
      const { setPresence } = useMatchbox();
      setPresence({
        location: {
          lat: roundCoarseCoord(next.lat),
          lng: roundCoarseCoord(next.lng),
          label: next.label ?? "Current area",
          detectedAt: next.updatedAt,
        },
      });
    } catch {
      // safe when called outside initialized matchbox state
    }
  }

  function commitLocation(
    next: UserLocationState,
    options: { syncToRadar?: boolean } = {},
  ): UserLocationState {
    location.value = next;
    status.value = "ready";
    error.value = null;
    writeStoredLocation(next);
    if (options.syncToRadar !== false) {
      syncCoarseRadarLocation(next);
    }
    return next;
  }

  async function resolveLabelIntoState(lat: number, lng: number, updatedAt: number): Promise<void> {
    const resolved = await reverseGeocodeLabel(lat, lng);
    if (!resolved || !location.value) return;
    if (location.value.updatedAt !== updatedAt) return;
    const patched: UserLocationState = { ...location.value, label: resolved };
    location.value = patched;
    writeStoredLocation(patched);
    syncCoarseRadarLocation(patched);
  }

  async function detectGps(
    options: { forceFresh?: boolean; resolveLabel?: boolean; syncToRadar?: boolean } = {},
  ): Promise<UserLocationState | null> {
    if (inflightDetect && !options.forceFresh) {
      return inflightDetect;
    }

    status.value = "locating";
    error.value = null;

    const run = async (): Promise<UserLocationState | null> => {
      try {
        const detected = await getCurrentCoords(
          options.forceFresh ? { maximumAge: 0 } : undefined,
        );
        const now = Date.now();
        const next: UserLocationState = {
          lat: detected.lat,
          lng: detected.lng,
          accuracyM: detected.accuracyM ?? null,
          label: null,
          source: "gps",
          updatedAt: now,
        };
        commitLocation(next, { syncToRadar: options.syncToRadar });
        if (options.resolveLabel !== false) {
          void resolveLabelIntoState(next.lat, next.lng, now);
        }
        return next;
      } catch (err: unknown) {
        if (!location.value) {
          status.value = "error";
        } else {
          status.value = "ready";
        }
        error.value = sanitizeErrorMessage(err, "Could not detect device location.");
        return null;
      } finally {
        if (inflightDetect === promise) {
          inflightDetect = null;
        }
      }
    };

    const promise = run();
    inflightDetect = promise;
    return promise;
  }

  function setManualLocation(input: {
    lat: number;
    lng: number;
    label?: string | null;
    source: "search" | "map_pin";
    syncToRadar?: boolean;
  }): UserLocationState {
    const now = Date.now();
    const cleanLabel = input.label?.trim() || null;
    const next: UserLocationState = {
      lat: input.lat,
      lng: input.lng,
      accuracyM: null,
      label: cleanLabel,
      source: input.source,
      updatedAt: now,
    };
    commitLocation(next, { syncToRadar: input.syncToRadar });
    if (!cleanLabel) {
      void resolveLabelIntoState(next.lat, next.lng, now);
    }
    return next;
  }

  async function ensureLocation(
    options: { maxAgeMs?: number; preferLiveGps?: boolean; syncToRadar?: boolean } = {},
  ): Promise<UserLocationState | null> {
    const current = location.value;
    if (current) {
      if (current.source === "search" || current.source === "map_pin") {
        if (!options.preferLiveGps) return current;
      } else {
        const ageMs = Date.now() - current.updatedAt;
        if (ageMs <= (options.maxAgeMs ?? GPS_DEFAULT_MAX_AGE_MS)) {
          return current;
        }
      }
    }
    return detectGps({ syncToRadar: options.syncToRadar });
  }

  function hydrateFromCoarseFallback(loc: { lat: number; lng: number; label?: string | null }) {
    if (location.value) return;
    commitLocation(
      {
        lat: loc.lat,
        lng: loc.lng,
        accuracyM: null,
        label: loc.label?.trim() || null,
        source: "search",
        updatedAt: Date.now(),
      },
      { syncToRadar: false },
    );
  }

  async function searchPlaces(query: string): Promise<LocationSuggestion[]> {
    const q = query.trim();
    if (q.length < 2) return [];
    const res = await apiClient.location.search({
      query: q,
      biasLat: location.value?.lat ?? undefined,
      biasLng: location.value?.lng ?? undefined,
    });
    return res.results;
  }

  function stopWatch(): void {
    if (activeWatchId !== null && typeof navigator !== "undefined" && "geolocation" in navigator) {
      navigator.geolocation.clearWatch(activeWatchId);
    }
    activeWatchId = null;
  }

  function startWatch(
    onMove: (next: UserLocationState) => void,
    options: { minMoveMeters?: number; onError?: () => void } = {},
  ): boolean {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      return false;
    }
    stopWatch();
    const minMoveM = options.minMoveMeters ?? 15;
    let lastDelivered: { lat: number; lng: number } | null = location.value
      ? { lat: location.value.lat, lng: location.value.lng }
      : null;

    activeWatchId = navigator.geolocation.watchPosition(
      (pos) => {
        const now = Date.now();
        const next: UserLocationState = {
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
          label: location.value?.label ?? null,
          source: "gps",
          updatedAt: now,
        };
        commitLocation(next);
        const moved = lastDelivered
          ? haversineMeters(lastDelivered.lat, lastDelivered.lng, next.lat, next.lng)
          : Infinity;
        if (moved >= minMoveM) {
          lastDelivered = { lat: next.lat, lng: next.lng };
          onMove(next);
        }
      },
      () => {
        stopWatch();
        options.onError?.();
      },
      { enableHighAccuracy: true, maximumAge: 10_000, timeout: 10_000 },
    );
    return true;
  }

  function clearLocation(): void {
    stopWatch();
    location.value = null;
    status.value = "idle";
    error.value = null;
    writeStoredLocation(null);
  }

  return {
    location,
    coords,
    status,
    error,
    isLowAccuracy,
    sourceBadge,
    detectGps,
    setManualLocation,
    ensureLocation,
    hydrateFromCoarseFallback,
    searchPlaces,
    startWatch,
    stopWatch,
    clearLocation,
  };
}
