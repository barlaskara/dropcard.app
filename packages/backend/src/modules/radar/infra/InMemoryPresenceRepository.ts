import {
  parseDevicePresence,
  serializeDevicePresence,
  type DevicePresenceMeta,
} from "../domain/PresenceCodec";
import type {
  InteractionDeviceRecord,
  OwnedDevicePresence,
  PresenceRepository,
} from "../ports/PresenceRepository";

export interface InMemoryDeviceRow {
  id: string;
  user_id: string | null;
  label: string | null;
  legacy_anon_token: string | null;
  last_seen_at: string;
}

export class InMemoryPresenceRepository implements PresenceRepository {
  devices = new Map<string, InMemoryDeviceRow>();
  activeChatCountByUser = new Map<string, number>();

  seedDevice(row: Partial<InMemoryDeviceRow> & { id: string }): InMemoryDeviceRow {
    const full: InMemoryDeviceRow = {
      user_id: null,
      label: null,
      legacy_anon_token: `tok-${row.id}`,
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
        legacy_anon_token: d.legacy_anon_token,
        presence: parseDevicePresence(d.label),
      }));
  }

  async countActiveChatsForUser(userId: string): Promise<number> {
    return this.activeChatCountByUser.get(userId) ?? 0;
  }
}
