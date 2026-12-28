import type { DevicePresenceMeta } from "../domain/PresenceCodec";

export interface OwnedDevicePresence {
  presence: DevicePresenceMeta;
}

export interface InteractionDeviceRecord {
  id: string;
  user_id: string | null;
  presence: DevicePresenceMeta;
}

export interface ActiveWaveRecord {
  from_user_id: string;
  to_user_id: string;
  to_device_id: string | null;
  created_at: string;
  expires_at: string;
}

export interface RecordWaveAtomicInput {
  fromUserId: string;
  fromDeviceId: string | null;
  toUserId: string;
  toDeviceId: string | null;
  createdAtIso: string;
  expiresAtIso: string;
  allowance: number;
}

export interface RecordWaveAtomicResult {
  status: "created" | "already_active" | "limit_reached";
  activeWaves: ActiveWaveRecord[];
}

/**
 * Isolates all persistence reads/writes of `devices.label` presence metadata
 * and expiring `radar_waves` behind a typed domain boundary.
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

  listActiveOutgoingWaves(userId: string, nowIso: string): Promise<ActiveWaveRecord[]>;

  hasActiveWave(fromUserId: string, toUserId: string, nowIso: string): Promise<boolean>;

  recordWaveAtomic(input: RecordWaveAtomicInput): Promise<RecordWaveAtomicResult>;
}
