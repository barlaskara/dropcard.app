import type { DrawCodeLocation, StoredDrawCode } from './types.ts';
import { computeSimilarity } from './similarity.ts';
import { CONFIG } from './config.ts';

const EARTH_RADIUS_METERS = 6371000;

/**
 * Calculates the great-circle distance between two geographic coordinates
 * using the Haversine formula in meters.
 */
export function haversineDistanceMeters(
  loc1: { latitude: number; longitude: number },
  loc2: { latitude: number; longitude: number }
): number {
  const dLat = ((loc2.latitude - loc1.latitude) * Math.PI) / 180;
  const dLon = ((loc2.longitude - loc1.longitude) * Math.PI) / 180;

  const lat1Rad = (loc1.latitude * Math.PI) / 180;
  const lat2Rad = (loc2.latitude * Math.PI) / 180;

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.sin(dLon / 2) * Math.sin(dLon / 2) * Math.cos(lat1Rad) * Math.cos(lat2Rad);

  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));

  return EARTH_RADIUS_METERS * c;
}

/**
 * Computes a latitude/longitude bounding box around a center point for a given radius.
 * Useful for fast SQL `BETWEEN` spatial indexing before exact haversine calculation.
 */
export function getBoundingBox(
  latitude: number,
  longitude: number,
  radiusMeters: number
): {
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
} {
  const latDelta = (radiusMeters / EARTH_RADIUS_METERS) * (180 / Math.PI);
  const cosLat = Math.cos((latitude * Math.PI) / 180);
  const lngDelta =
    cosLat !== 0
      ? (radiusMeters / (EARTH_RADIUS_METERS * cosLat)) * (180 / Math.PI)
      : (radiusMeters / EARTH_RADIUS_METERS) * (180 / Math.PI);

  return {
    minLat: Math.max(-90, latitude - latDelta),
    maxLat: Math.min(90, latitude + latDelta),
    minLng: Math.max(-180, longitude - lngDelta),
    maxLng: Math.min(180, longitude + lngDelta),
  };
}

/**
 * Checks if two locations are within a specified distance threshold.
 */
export function isWithinRadius(
  loc1?: DrawCodeLocation,
  loc2?: DrawCodeLocation,
  radiusMeters = 5000
): boolean {
  if (!loc1 || !loc2) return false;
  return haversineDistanceMeters(loc1, loc2) <= radiusMeters;
}

/**
 * Human-friendly distance formatting (e.g., "45 m", "1.2 km", "850 km").
 */
export function formatDistance(meters: number): string {
  if (meters < 1000) {
    return `${Math.round(meters)} m`;
  }
  if (meters < 100000) {
    return `${(meters / 1000).toFixed(1)} km`;
  }
  return `${Math.round(meters / 1000)} km`;
}

export interface DuplicateCheckResult {
  isDuplicate: boolean;
  conflictingCode?: StoredDrawCode;
  score?: number;
  distanceMeters?: number;
  message?: string;
  // If drawing matched an existing one far away, it's allowed but surfaced for awareness
  remoteMatch?: {
    code: StoredDrawCode;
    score: number;
    distanceMeters: number;
  };
}

/**
 * Location-Aware Duplicate Validation Rule:
 *
 * Checks if a newly drawn bitmap is too similar to any existing code.
 * CRITICAL RULE:
 * If a drawing is visually similar (>= 0.82) to an existing code, but they are
 * far away from each other (> maxConflictRadiusMeters), IT IS OKAY and allowed!
 *
 * Only drawings that are BOTH visually similar AND located within the same vicinity
 * trigger a duplicate rejection. If neither code has a location, it falls back
 * to global duplicate prevention.
 */
export function checkDuplicateWithLocation(
  candidateBitmap: Uint8Array,
  existingCodes: StoredDrawCode[],
  candidateLocation?: DrawCodeLocation,
  maxConflictRadiusMeters = 5000
): DuplicateCheckResult {
  let highestRemoteMatch: { code: StoredDrawCode; score: number; distanceMeters: number } | null = null;

  for (const existing of existingCodes) {
    const sim = computeSimilarity(candidateBitmap, existing.bitmap);
    if (sim.score >= CONFIG.DUPLICATE_REJECT_THRESHOLD) {
      // Both have geographic coordinates: check physical distance
      if (candidateLocation && existing.location) {
        const distance = haversineDistanceMeters(candidateLocation, existing.location);
        const conflictThreshold = Math.max(
          candidateLocation.radiusMeters || maxConflictRadiusMeters,
          existing.location.radiusMeters || maxConflictRadiusMeters
        );

        if (distance <= conflictThreshold) {
          // CONFLICT: Visually similar AND in the same area
          const distStr = formatDistance(distance);
          const locationLabel = existing.location.name ? ` near ${existing.location.name}` : '';
          return {
            isDuplicate: true,
            conflictingCode: existing,
            score: sim.score,
            distanceMeters: distance,
            message: `Drawing is too similar to existing DrawCode "${existing.title || 'Untitled'}"${locationLabel} (${(sim.score * 100).toFixed(0)}% match, ${distStr} away). In this local area, codes must be distinct.`,
          };
        } else {
          // FAR AWAY: It is okay! Keep track of highest remote match for informational feedback
          if (!highestRemoteMatch || sim.score > highestRemoteMatch.score) {
            highestRemoteMatch = {
              code: existing,
              score: sim.score,
              distanceMeters: distance,
            };
          }
        }
      } else {
        // At least one code does NOT have a location.
        // If neither has a location, enforce global uniqueness.
        // If candidate has location but existing is global, enforce conflict unless explicitly decoupled.
        return {
          isDuplicate: true,
          conflictingCode: existing,
          score: sim.score,
          message: `Drawing is too similar to global DrawCode "${existing.title || 'Untitled'}" (${(sim.score * 100).toFixed(0)}% match). Tag your drawing with a location to allow local reuse.`,
        };
      }
    }
  }

  return {
    isDuplicate: false,
    remoteMatch: highestRemoteMatch || undefined,
  };
}
