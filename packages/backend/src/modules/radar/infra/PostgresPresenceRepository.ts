import type { Pool } from "pg";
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
import { toIsoOrNull } from "../../../kernel/pgHelpers";

export interface PostgresPresenceRepositoryDeps {
  getPool: () => Pool;
}

export class PostgresPresenceRepository implements PresenceRepository {
  constructor(private readonly deps: PostgresPresenceRepositoryDeps) {}

  async getOwnedDevicePresence(
    deviceId: string,
    userId: string,
  ): Promise<OwnedDevicePresence | null> {
    const res = await this.deps
      .getPool()
      .query(`SELECT label, user_id FROM public.devices WHERE id = $1 LIMIT 1`, [deviceId]);
    const dev = res.rows[0] as { label: string | null; user_id: string | null } | undefined;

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
    const pool = this.deps.getPool();
    const res = await pool.query(`SELECT user_id FROM public.devices WHERE id = $1 LIMIT 1`, [
      deviceId,
    ]);
    const dev = res.rows[0] as { user_id: string | null } | undefined;

    if (!dev || (dev.user_id && dev.user_id !== userId)) {
      return false;
    }

    const serialized = serializeDevicePresence(meta, options?.nowMs);
    if (options?.touchLastSeenIso) {
      await pool.query(
        `UPDATE public.devices SET label = $1, user_id = $2, last_seen_at = $3 WHERE id = $4`,
        [serialized, userId, options.touchLastSeenIso, deviceId],
      );
    } else {
      await pool.query(`UPDATE public.devices SET label = $1, user_id = $2 WHERE id = $3`, [
        serialized,
        userId,
        deviceId,
      ]);
    }

    return true;
  }

  async getPresenceByDeviceIds(deviceIds: string[]): Promise<Map<string, DevicePresenceMeta>> {
    const map = new Map<string, DevicePresenceMeta>();
    if (deviceIds.length === 0) return map;

    const res = await this.deps
      .getPool()
      .query(`SELECT id, label FROM public.devices WHERE id = ANY($1::uuid[])`, [deviceIds]);

    for (const d of res.rows as Array<{ id: string; label?: string | null }>) {
      map.set(d.id, parseDevicePresence(d.label));
    }
    return map;
  }

  async listUserDevicesPresence(
    userId: string,
  ): Promise<Array<{ id: string; presence: DevicePresenceMeta }>> {
    const res = await this.deps
      .getPool()
      .query(
        `SELECT id, label, last_seen_at FROM public.devices WHERE user_id = $1 ORDER BY last_seen_at DESC`,
        [userId],
      );

    return (res.rows as Array<{ id: string; label?: string | null }>).map((d) => ({
      id: d.id,
      presence: parseDevicePresence(d.label),
    }));
  }

  async findDevicesForInteraction(deviceIds: string[]): Promise<InteractionDeviceRecord[]> {
    if (deviceIds.length === 0) return [];
    const res = await this.deps
      .getPool()
      .query(
        `SELECT id, user_id, label, legacy_anon_token FROM public.devices WHERE id = ANY($1::uuid[])`,
        [deviceIds],
      );

    return (
      res.rows as Array<{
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
    const res = await this.deps.getPool().query(
      `SELECT id, kind, expires_at, last_activity_at
       FROM public.chats
       WHERE participant_a_id = $1 OR participant_b_id = $1`,
      [userId],
    );

    let count = 0;
    for (const c of res.rows as Array<{
      kind?: string | null;
      expires_at?: string | Date | null;
      last_activity_at?: string | Date | null;
    }>) {
      if (
        !isChatRecordExpired(
          {
            kind: c.kind,
            expires_at: toIsoOrNull(c.expires_at),
            last_activity_at: toIsoOrNull(c.last_activity_at),
          },
          nowMs,
        )
      ) {
        count += 1;
      }
    }
    return count;
  }
}
