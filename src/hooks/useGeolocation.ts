import { useCallback, useEffect, useRef, useState } from "react";

export type GeoStatus = "idle" | "locating" | "ready" | "error";
export type GeoSource = "gps" | "search" | null;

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
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "Could not detect device location. Search your address below.";
}

/**
 * Promise helper for one-shot browser GPS resolution with automatic
 * high-accuracy -> coarse/network fallback when GPS times out indoors.
 */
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

    // Permission denied: don't retry with coarse accuracy
    if (code === 1 || options?.enableHighAccuracy === false) {
      throw new Error(formatGeolocationError(err));
    }

    // Fallback to faster network / Wi-Fi positioning when high-accuracy GPS fails or times out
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

/**
 * Shared stateful location hook supporting both device GPS detection
 * and manual OpenStreetMap address selection.
 */
export function useGeolocation() {
  const [status, setStatus] = useState<GeoStatus>("idle");
  const [coords, setCoords] = useState<GeoCoords | null>(null);
  const [source, setSource] = useState<GeoSource>(null);
  const [error, setError] = useState<string | null>(null);
  const mountedRef = useRef(true);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  const requestLocation = useCallback(async (options?: PositionOptions): Promise<GeoCoords | null> => {
    setStatus("locating");
    setError(null);
    try {
      const next = await getCurrentCoords(options);
      if (!mountedRef.current) return null;
      setCoords(next);
      setSource("gps");
      setStatus("ready");
      setError(null);
      return next;
    } catch (err: unknown) {
      if (!mountedRef.current) return null;
      setStatus((prev) => (prev === "ready" ? "ready" : "error"));
      setError(err instanceof Error ? err.message : "Could not detect device location.");
      return null;
    }
  }, []);

  const setManualLocation = useCallback((next: GeoCoords) => {
    setCoords({ lat: next.lat, lng: next.lng, accuracyM: null });
    setSource("search");
    setStatus("ready");
    setError(null);
  }, []);

  const clearLocation = useCallback(() => {
    setCoords(null);
    setSource(null);
    setStatus("idle");
    setError(null);
  }, []);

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
