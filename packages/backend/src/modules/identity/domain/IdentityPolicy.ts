import type { ActorIdentity } from "../../../kernel/context";

export const MAX_ACTIVE_DEVICES_PER_USER = 5;
export const STALE_DEVICE_AGE_MS = 30 * 24 * 60 * 60 * 1000;

export interface DeviceRecord {
  id: string;
  user_id: string | null;
  revoked_at: string | null;
  public_key_jwk?: Record<string, unknown> | null;
  last_seen_at?: string | null;
}

export interface DeviceChallengeRecord {
  nonce: string;
  device_id: string;
  expires_at: string;
  used_at: string | null;
}

/**
 * Strict ownership boundary: never let a signed-out caller or a different user
 * access an email-owned device record.
 */
export function evaluateDeviceAccess(
  device: Pick<DeviceRecord, "id" | "user_id" | "revoked_at"> | null,
  authUserId: string | null,
  hasAuthHeader: boolean,
): ActorIdentity {
  if (!device || device.revoked_at) {
    return {
      deviceId: null,
      userId: authUserId,
      requiresRotation: Boolean(device?.revoked_at),
      deviceMismatch: false,
    };
  }

  if (device.user_id != null && device.user_id !== authUserId) {
    const definiteSwitchOrSignedOut = authUserId !== null || !hasAuthHeader;
    return {
      deviceId: null,
      userId: authUserId,
      requiresRotation: definiteSwitchOrSignedOut,
      deviceMismatch: true,
    };
  }

  return {
    deviceId: device.id,
    userId: authUserId,
    requiresRotation: false,
    deviceMismatch: false,
  };
}

/**
 * Keeps up to `MAX_ACTIVE_DEVICES_PER_USER` active devices seen within
 * `STALE_DEVICE_AGE_MS`, marking excess or stale devices for safe migration.
 */
export function selectDevicesToRetire(
  devices: Array<{ id: string; last_seen_at?: string | null }>,
  currentDeviceId: string,
  nowMs = Date.now(),
): { activeKeptIds: string[]; staleOrExcessIds: string[] } {
  const cutoffMs = nowMs - STALE_DEVICE_AGE_MS;
  const activeKeptIds: string[] = [currentDeviceId];
  const staleOrExcessIds: string[] = [];

  for (const dev of devices) {
    if (dev.id === currentDeviceId) continue;
    const seenMs = Date.parse(dev.last_seen_at ?? "");
    const isStale = Number.isFinite(seenMs) ? seenMs < cutoffMs : false;
    if (!isStale && activeKeptIds.length < MAX_ACTIVE_DEVICES_PER_USER) {
      activeKeptIds.push(dev.id);
    } else {
      staleOrExcessIds.push(dev.id);
    }
  }

  return { activeKeptIds, staleOrExcessIds };
}
