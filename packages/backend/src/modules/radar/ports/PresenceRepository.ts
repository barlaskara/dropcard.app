import type { DevicePresenceMeta } from "../domain/PresenceCodec";

export interface OwnedDevicePresence {
  presence: DevicePresenceMeta;
}

export interface InteractionDeviceRecord {
  id: string;
  user_id: string | null;
  legacy_anon_token: string | null;
  presence: DevicePresenceMeta;
}

/**
 * Isolates all persistence reads/writes of `devices.label` presence metadata
 * behind a typed domain boundary.
 */
export interface PresenceRepository {
  getOwnedDevicePresence(
    deviceId: string,
    userId: string,
  ): Promise<OwnedDevicePresence | null>;

  saveOwnedDevicePresence(
    deviceId: string,
    userId: string,
    meta: DevicePresenceMeta,
    options?: { touchLastSeenIso?: string; nowMs?: number },
  ): Promise<boolean>;

  getPresenceByDeviceIds(deviceIds: string[]): Promise<Map<string, DevicePresenceMeta>>;

  listUserDevicesPresence(userId: string): Promise<Array<{ id: string; presence: DevicePresenceMeta }>>;

  findDevicesForInteraction(deviceIds: string[]): Promise<InteractionDeviceRecord[]>;

  countActiveChatsForUser(userId: string, nowMs: number): Promise<number>;
}
