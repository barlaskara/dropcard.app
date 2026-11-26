import { isChatRecordExpired } from "../../chats";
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

export interface SupabasePresenceRepositoryDeps {
  supabase: any;
}

export class SupabasePresenceRepository implements PresenceRepository {
  constructor(private readonly deps: SupabasePresenceRepositoryDeps) {}

  async getOwnedDevicePresence(
    deviceId: string,
    userId: string,
  ): Promise<OwnedDevicePresence | null> {
    const { data: dev } = await this.deps.supabase
      .from("devices")
      .select("label, user_id")
      .eq("id", deviceId)
      .maybeSingle();

    if (!dev || (dev.user_id && dev.user_id !== userId)) {
      return null;
    }

    return { presence: parseDevicePresence(dev.label) };
  }

  async saveOwnedDevicePresence(
    deviceId: string,
    userId: string,
    meta: DevicePresenceMeta,
    options?: { touchLastSeenIso?: string; nowMs?: number },
  ): Promise<boolean> {
    const { data: dev } = await this.deps.supabase
      .from("devices")
      .select("user_id")
      .eq("id", deviceId)
      .maybeSingle();

    if (!dev || (dev.user_id && dev.user_id !== userId)) {
      return false;
    }

    await this.deps.supabase
      .from("devices")
      .update({
        label: serializeDevicePresence(meta, options?.nowMs),
        user_id: userId,
        ...(options?.touchLastSeenIso ? { last_seen_at: options.touchLastSeenIso } : {}),
      })
      .eq("id", deviceId);

    return true;
  }

  async getPresenceByDeviceIds(deviceIds: string[]): Promise<Map<string, DevicePresenceMeta>> {
    const map = new Map<string, DevicePresenceMeta>();
    if (deviceIds.length === 0) return map;

    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, label")
      .in("id", deviceIds);

    for (const d of (data ?? []) as Array<{ id: string; label?: string | null }>) {
      map.set(d.id, parseDevicePresence(d.label));
    }
    return map;
  }

  async listUserDevicesPresence(
    userId: string,
  ): Promise<Array<{ id: string; presence: DevicePresenceMeta }>> {
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, label, last_seen_at")
      .eq("user_id", userId)
      .order("last_seen_at", { ascending: false });

    return ((data ?? []) as Array<{ id: string; label?: string | null }>).map((d) => ({
      id: d.id,
      presence: parseDevicePresence(d.label),
    }));
  }

  async findDevicesForInteraction(deviceIds: string[]): Promise<InteractionDeviceRecord[]> {
    if (deviceIds.length === 0) return [];
    const { data } = await this.deps.supabase
      .from("devices")
      .select("id, user_id, label, legacy_anon_token")
      .in("id", deviceIds);

    return (
      (data ?? []) as Array<{
        id: string;
        user_id: string | null;
        label?: string | null;
        legacy_anon_token?: string | null;
      }>
    ).map((d) => ({
      id: d.id,
      user_id: d.user_id ?? null,
      legacy_anon_token: d.legacy_anon_token ?? null,
      presence: parseDevicePresence(d.label),
    }));
  }

  async countActiveChatsForUser(userId: string, nowMs: number): Promise<number> {
    const { data: userChats } = await this.deps.supabase
      .from("chats")
      .select("id, kind, expires_at, last_activity_at")
      .or(`participant_a_id.eq.${userId},participant_b_id.eq.${userId}`);

    let count = 0;
    for (const c of (userChats ?? []) as Array<{
      kind?: string | null;
      expires_at?: string | null;
      last_activity_at?: string | null;
    }>) {
      if (!isChatRecordExpired(c, nowMs)) count += 1;
    }
    return count;
  }
}
