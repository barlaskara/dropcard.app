import { onUnmounted, ref } from "vue";
import { sanitizeErrorMessage } from "~/utils/sanitize-error";

export type GeoStatus = "idle" | "locating" | "ready" | "error";
export type GeoSource = "gps" | "search" | "map_pin" | null;

export interface GeoCoords {
  lat: number;
  lng: number;
  accuracyM?: number | null;
}

function getPositionOnce(options: PositionOptions): Promise<GeolocationPosition> {
  return new Promise<GeolocationPosition>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

function formatGeolocationError(err: unknown): string {
  if (typeof err === "object" && err !== null && "code" in err) {
    const code = Number((err as { code?: unknown }).code);
    if (code === 1) {
      return "Location permission denied. Allow GPS or search your address below.";
    }
    if (code === 2) {
      return "GPS signal unavailable here. Try searching your address below.";
    }
    if (code === 3) {
      return "GPS timed out. Retry or search your address below.";
    }
  }
  return sanitizeErrorMessage(err, "Could not detect device location. Search your address below.");
}

export async function getCurrentCoords(options?: PositionOptions): Promise<GeoCoords> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    throw new Error("Device GPS is not supported by this browser.");
  }

  try {
    const pos = await getPositionOnce({
      enableHighAccuracy: true,
      timeout: 8000,
      maximumAge: 60000,
      ...options,
    });
    return {
      lat: pos.coords.latitude,
      lng: pos.coords.longitude,
      accuracyM: Number.isFinite(pos.coords.accuracy) ? Math.round(pos.coords.accuracy) : null,
    };
  } catch (err: unknown) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? Number((err as { code?: unknown }).code)
        : 0;

    if (code === 1 || options?.enableHighAccuracy === false) {
      throw new Error(formatGeolocationError(err));
    }

    try {
      const coarse = await getPositionOnce({
        enableHighAccuracy: false,
        timeout: 8000,
        maximumAge: 300000,
      });
      return {
        lat: coarse.coords.latitude,
        lng: coarse.coords.longitude,
        accuracyM: Number.isFinite(coarse.coords.accuracy)
          ? Math.round(coarse.coords.accuracy)
          : null,
      };
    } catch (fallbackErr: unknown) {
      throw new Error(formatGeolocationError(fallbackErr));
    }
  }
}

export function useGeolocation() {
  const status = ref<GeoStatus>("idle");
  const coords = ref<GeoCoords | null>(null);
  const source = ref<GeoSource>(null);
  const error = ref<string | null>(null);
  let mounted = true;

  onUnmounted(() => {
    mounted = false;
  });

  async function requestLocation(options?: PositionOptions): Promise<GeoCoords | null> {
    status.value = "locating";
    error.value = null;
    try {
      const next = await getCurrentCoords(options);
      if (!mounted) return null;
      coords.value = next;
      source.value = "gps";
      status.value = "ready";
      error.value = null;
      return next;
    } catch (err: unknown) {
      if (!mounted) return null;
      if (status.value !== "ready") status.value = "error";
      error.value = sanitizeErrorMessage(err, "Could not detect device location.");
      return null;
    }
  }

  function setManualLocation(next: GeoCoords, nextSource: "search" | "map_pin" = "search") {
    coords.value = { lat: next.lat, lng: next.lng, accuracyM: null };
    source.value = nextSource;
    status.value = "ready";
    error.value = null;
  }

  function clearLocation() {
    coords.value = null;
    source.value = null;
    status.value = "idle";
    error.value = null;
  }

  return {
    status,
    coords,
    source,
    error,
    requestLocation,
    setManualLocation,
    clearLocation,
  };
}
