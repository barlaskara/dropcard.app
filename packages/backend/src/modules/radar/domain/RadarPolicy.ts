import type { RadarPeerDto } from "@dropnote/contracts";
import type { ActorIdentity } from "../../../kernel/context";

export const CHECKIN_ACTIVE_WINDOW_MS = 30 * 60 * 1000;
export const PEER_IDLE_THRESHOLD_MS = 10 * 60 * 1000;

const SUFFIX_ALPHABET = "abcdefghjkmnpqrstuvwxyz23456789";

export function makeRandomSpaceSuffix(len = 4): string {
  const bytes = new Uint8Array(len);
  crypto.getRandomValues(bytes);
  let out = "";
  for (let i = 0; i < len; i++) {
    out += SUFFIX_ALPHABET[bytes[i]! % SUFFIX_ALPHABET.length];
  }
  return out;
}

/**
 * Strict host ownership invariant:
 * Once `host_id` is non-null, ONLY a matching verified `userId` acts as host.
 */
export function isSpaceHost(
  space: { short_id?: string | null; host_id: string | null; host_device_id: string | null },
  actor: Pick<ActorIdentity, "userId" | "deviceId">,
): boolean {
  if (space.short_id === "open") return false;
  if (space.host_id != null) {
    return actor.userId != null && space.host_id === actor.userId;
  }
  if (space.host_device_id != null) {
    return actor.deviceId != null && space.host_device_id === actor.deviceId;
  }
  return false;
}

export function isSpaceExpired(endsAt: string | null | undefined, nowMs: number): boolean {
  if (!endsAt) return false;
  const ts = Date.parse(endsAt);
  return Number.isFinite(ts) && ts <= nowMs;
}

export function sortProjectedPeers(peers: RadarPeerDto[]): RadarPeerDto[] {
  return [...peers].sort((a, b) => {
    const aVenue = a.sharedSpaces.some((s) => s.id !== "open") ? 1 : 0;
    const bVenue = b.sharedSpaces.some((s) => s.id !== "open") ? 1 : 0;
    if (aVenue !== bVenue) return bVenue - aVenue;
    if (a.distanceKm != null && b.distanceKm != null && a.distanceKm !== b.distanceKm) {
      return a.distanceKm - b.distanceKm;
    }
    return b.lastSeenAt - a.lastSeenAt;
  });
}
