import {
  parseDevicePresence,
  serializeDevicePresence,
  type DevicePresenceMeta,
} from "../domain/PresenceCodec";
import type {
  ActiveWaveRecord,
  InteractionDeviceRecord,
  OwnedDevicePresence,
  PresenceRepository,
  RecordWaveAtomicInput,
  RecordWaveAtomicResult,
} from "../ports/PresenceRepository";

export interface InMemoryDeviceRow {
  id: string;
  user_id: string | null;
  label: string | null;
  last_seen_at: string;
}

export class InMemoryPresenceRepository implements PresenceRepository {
  devices = new Map<string, InMemoryDeviceRow>();
  activeChatCountByUser = new Map<string, number>();
  waves: ActiveWaveRecord[] = [];

  seedDevice(row: Partial<InMemoryDeviceRow> & { id: string }): InMemoryDeviceRow {
    const full: InMemoryDeviceRow = {
      user_id: null,
      label: null,
      last_seen_at: new Date().toISOString(),
      ...row,
    };
    this.devices.set(row.id, full);
    return full;
  }

  async getOwnedDevicePresence(
    deviceId: string,
    userId: string,
  ): Promise<OwnedDevicePresence | null> {
    const dev = this.devices.get(deviceId);
    if (!dev || (dev.user_id && dev.user_id !== userId)) return null;
    return { presence: parseDevicePresence(dev.label) };
  }

  async saveOwnedDevicePresence(
    deviceId: string,
    userId: string,
    meta: DevicePresenceMeta,
    options?: { touchLastSeenIso?: string; nowMs?: number },
  ): Promise<boolean> {
    const dev = this.devices.get(deviceId);
    if (!dev || (dev.user_id && dev.user_id !== userId)) return false;

    dev.label = serializeDevicePresence(meta, options?.nowMs);
    dev.user_id = userId;
    if (options?.touchLastSeenIso) {
      dev.last_seen_at = options.touchLastSeenIso;
    }
    return true;
  }

  async getPresenceByDeviceIds(deviceIds: string[]): Promise<Map<string, DevicePresenceMeta>> {
    const map = new Map<string, DevicePresenceMeta>();
    for (const id of deviceIds) {
      const dev = this.devices.get(id);
      if (dev) map.set(id, parseDevicePresence(dev.label));
    }
    return map;
  }

  async listUserDevicesPresence(
    userId: string,
  ): Promise<Array<{ id: string; presence: DevicePresenceMeta }>> {
    return Array.from(this.devices.values())
      .filter((d) => d.user_id === userId)
      .sort((a, b) => Date.parse(b.last_seen_at) - Date.parse(a.last_seen_at))
      .map((d) => ({ id: d.id, presence: parseDevicePresence(d.label) }));
  }

  async findDevicesForInteraction(deviceIds: string[]): Promise<InteractionDeviceRecord[]> {
    return deviceIds
      .map((id) => this.devices.get(id))
      .filter((d): d is InMemoryDeviceRow => Boolean(d))
      .map((d) => ({
        id: d.id,
        user_id: d.user_id,
        presence: parseDevicePresence(d.label),
      }));
  }

  async countActiveChatsForUser(userId: string): Promise<number> {
    return this.activeChatCountByUser.get(userId) ?? 0;
  }

  async listActiveOutgoingWaves(userId: string, nowIso: string): Promise<ActiveWaveRecord[]> {
    const nowMs = Date.parse(nowIso);
    return this.waves
      .filter((w) => w.from_user_id === userId && Date.parse(w.expires_at) > nowMs)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at));
  }

  async hasActiveWave(fromUserId: string, toUserId: string, nowIso: string): Promise<boolean> {
    const nowMs = Date.parse(nowIso);
    return this.waves.some(
      (w) =>
        w.from_user_id === fromUserId &&
        w.to_user_id === toUserId &&
        Date.parse(w.expires_at) > nowMs,
    );
  }

  async recordWaveAtomic(input: RecordWaveAtomicInput): Promise<RecordWaveAtomicResult> {
    const activeWaves = await this.listActiveOutgoingWaves(input.fromUserId, input.createdAtIso);
    if (activeWaves.some((w) => w.to_user_id === input.toUserId)) {
      return { status: "already_active", activeWaves };
    }
    if (activeWaves.length >= input.allowance) {
      return { status: "limit_reached", activeWaves };
    }

    const record: ActiveWaveRecord = {
      from_user_id: input.fromUserId,
      to_user_id: input.toUserId,
      to_device_id: input.toDeviceId,
      created_at: input.createdAtIso,
      expires_at: input.expiresAtIso,
    };
    const existingIdx = this.waves.findIndex(
      (w) => w.from_user_id === input.fromUserId && w.to_user_id === input.toUserId,
    );
    if (existingIdx >= 0) {
      this.waves[existingIdx] = record;
    } else {
      this.waves.push(record);
    }
    return { status: "created", activeWaves: [...activeWaves, record] };
  }
}
