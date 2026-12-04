import { computed, onUnmounted, ref } from "vue";
import { useGeolocation, type GeoCoords } from "~/composables/useGeolocation";
import { reverseGeocodeLabel, useUserLocation } from "~/features/location/useUserLocation";

export { reverseGeocodeLabel };

export interface UseLocationLockOptions {
  defaultRadiusM?: number;
  onClearError?: () => void;
}

export function useLocationLock(options: UseLocationLockOptions = {}) {
  const defaultRadiusM = options.defaultRadiusM ?? 300;
  const pinLocation = ref(false);
  const radiusM = ref(defaultRadiusM);
  const locationLabel = ref("");

  const { location: sharedLocation, setManualLocation: setSharedManualLocation } =
    useUserLocation();

  const {
    status: geoStatus,
    coords: geoCoords,
    source: geoSource,
    error: geoError,
    requestLocation,
    setManualLocation,
    clearLocation,
  } = useGeolocation();

  let mounted = true;
  onUnmounted(() => {
    mounted = false;
  });

  async function requestGps(): Promise<GeoCoords | null> {
    const next = await requestLocation();
    if (!next || !mounted) return null;
    options.onClearError?.();

    const resolved = await reverseGeocodeLabel(next.lat, next.lng);
    if (mounted && resolved && !locationLabel.value.trim()) {
      locationLabel.value = resolved;
    }
    return next;
  }

  function selectOsmLocation(coords: GeoCoords, label: string): void {
    setManualLocation(coords, "search");
    locationLabel.value = label;
    setSharedManualLocation({
      lat: coords.lat,
      lng: coords.lng,
      label,
      source: "search",
    });
    options.onClearError?.();
  }

  function togglePinLocation(): void {
    const next = !pinLocation.value;
    pinLocation.value = next;
    if (next && !geoCoords.value) {
      const shared = sharedLocation.value;
      if (shared) {
        setManualLocation(
          { lat: shared.lat, lng: shared.lng, accuracyM: shared.accuracyM },
          shared.source === "gps" ? "search" : shared.source,
        );
        if (shared.label && !locationLabel.value.trim()) {
          locationLabel.value = shared.label;
        }
      } else {
        void requestGps();
      }
    }
  }

  function resetLocationLock(): void {
    pinLocation.value = false;
    radiusM.value = defaultRadiusM;
    locationLabel.value = "";
    clearLocation();
  }

  const pinPayload = computed(() => {
    const active = pinLocation.value && geoCoords.value != null;
    return {
      lat: active ? geoCoords.value!.lat : undefined,
      lng: active ? geoCoords.value!.lng : undefined,
      radiusM: active ? radiusM.value : undefined,
      locationLabel:
        pinLocation.value && locationLabel.value.trim()
          ? locationLabel.value.trim()
          : undefined,
    };
  });

  return {
    pinLocation,
    radiusM,
    locationLabel,
    geoStatus,
    geoCoords,
    geoSource,
    geoError,
    pinPayload,
    requestGps,
    selectOsmLocation,
    togglePinLocation,
    resetLocationLock,
  };
}
