export const LOW_ACCURACY_GPS_THRESHOLD_M = 250;

export type UserLocationSource = "gps" | "search" | "map_pin";

export function haversineMeters(
  lat1: number,
  lng1: number,
  lat2: number,
  lng2: number,
): number {
  const rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad;
  const dLng = (lng2 - lng1) * rad;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLng / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

export function isLowAccuracyGps(
  source: UserLocationSource | null | undefined,
  accuracyM: number | null | undefined,
): boolean {
  return (
    source === "gps" &&
    typeof accuracyM === "number" &&
    Number.isFinite(accuracyM) &&
    accuracyM > LOW_ACCURACY_GPS_THRESHOLD_M
  );
}

export function formatLocationSourceBadge(
  source: UserLocationSource | null | undefined,
  accuracyM: number | null | undefined,
): string {
  if (source === "map_pin") return "Map pin";
  if (source === "search") return "OSM address";
  if (source === "gps") {
    if (typeof accuracyM === "number" && Number.isFinite(accuracyM)) {
      if (accuracyM >= 1000) {
        return `Browser GPS ±${(accuracyM / 1000).toFixed(1)} km`;
      }
      return `GPS ±${Math.round(accuracyM)} m`;
    }
    return "GPS";
  }
  return "Location unset";
}

export function formatCoordsShort(lat: number, lng: number): string {
  return `${lat.toFixed(4)}, ${lng.toFixed(4)}`;
}
