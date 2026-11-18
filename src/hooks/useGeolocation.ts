import { useCallback, useEffect, useRef, useState } from "react";

export type GeoStatus = "idle" | "locating" | "ready" | "error";

export interface GeoCoords {
  lat: number;
  lng: number;
}

/**
 * Promise helper for one-shot browser GPS resolution.
 */
export function getCurrentCoords(options?: PositionOptions): Promise<GeoCoords> {
  if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
    return Promise.reject(new Error("GPS is not supported by this browser."));
  }
  return new Promise<GeoCoords>((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => reject(new Error(err.message || "Location access denied.")),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000, ...options },
    );
  });
}

/**
 * Shared stateful GPS hook for DrawCode location-pinning & verification.
 */
export function useGeolocation() {
  const [status, setStatus] = useState<GeoStatus>("idle");
  const [coords, setCoords] = useState<GeoCoords | null>(null);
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
      setStatus("ready");
      setError(null);
      return next;
    } catch (err: unknown) {
      if (!mountedRef.current) return null;
      setStatus("error");
      setError(err instanceof Error ? err.message : "Location access denied.");
      return null;
    }
  }, []);

  return { status, coords, error, requestLocation };
}
