import { DEFAULT_CHAT_RETENTION_CONFIG } from "@dropnote/contracts";
import type { Pool } from "pg";
import { isValidUuid, toIso } from "../../../kernel/pgHelpers";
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

export interface PostgresPresenceRepositoryDeps {
  getPool: () => Pool;
}

function mapWaveRow(r: Record<string, unknown>): ActiveWaveRecord {
  return {
    from_user_id: String(r.from_user_id),
    to_user_id: String(r.to_user_id),
    to_device_id: (r.to_device_id as string | null) ?? null,
    created_at: toIso(r.created_at as string | Date),
    expires_at: toIso(r.expires_at as string | Date),
  };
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
    const serialized = serializeDevicePresence(meta, options?.nowMs);
    const res = options?.touchLastSeenIso
      ? await pool.query(
          `UPDATE public.devices
           SET label = $1, user_id = $2, last_seen_at = $3
           WHERE id = $4 AND (user_id IS NULL OR user_id = $2)`,
          [serialized, userId, options.touchLastSeenIso, deviceId],
        )
      : await pool.query(
          `UPDATE public.devices
           SET label = $1, user_id = $2
           WHERE id = $3 AND (user_id IS NULL OR user_id = $2)`,
          [serialized, userId, deviceId],
        );

    return (res.rowCount ?? 0) > 0;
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
        `SELECT id, user_id, label FROM public.devices WHERE id = ANY($1::uuid[])`,
        [deviceIds],
      );

    return (
      res.rows as Array<{
        id: string;
        user_id: string | null;
        label?: string | null;
      }>
    ).map((d) => ({
      id: d.id,
      user_id: d.user_id ?? null,
      presence: parseDevicePresence(d.label),
    }));
  }

  async countActiveChatsForUser(userId: string, nowMs: number): Promise<number> {
    if (!isValidUuid(userId)) return 0;
    const pendingCutoffIso = new Date(
      nowMs - DEFAULT_CHAT_RETENTION_CONFIG.pendingNoteDeleteDays * 86_400_000,
    ).toISOString();
    const nowIso = new Date(nowMs).toISOString();
    const res = await this.deps.getPool().query(
      `SELECT count(*)::int AS cnt
       FROM public.chats c
       WHERE (c.participant_a_id = $1::uuid OR c.participant_b_id = $1::uuid)
         AND c.left_a_at IS NULL
         AND c.left_b_at IS NULL
         AND c.frozen_at IS NULL
         AND NOT (
           c.kind = 'note'
           AND c.device_b IS NULL
           AND c.participant_b_id IS NULL
           AND (
             GREATEST(c.last_activity_at, COALESCE(c.unarchived_a_at, c.created_at)) <= $2::timestamptz
             OR (
               c.qr_code_id IS NOT NULL
               AND EXISTS (
                 SELECT 1 FROM public.qr_codes q
                 WHERE q.id = c.qr_code_id AND q.expires_at <= $3::timestamptz
               )
             )
           )
         )`,
      [userId, pendingCutoffIso, nowIso],
    );
    return Number((res.rows[0] as { cnt?: number } | undefined)?.cnt ?? 0);
  }

  async listActiveOutgoingWaves(userId: string, nowIso: string): Promise<ActiveWaveRecord[]> {
    if (!isValidUuid(userId)) return [];
    const res = await this.deps.getPool().query(
      `SELECT from_user_id, to_user_id, to_device_id, created_at, expires_at
       FROM public.radar_waves
       WHERE from_user_id = $1::uuid
         AND expires_at > $2::timestamptz
       ORDER BY created_at ASC`,
      [userId, nowIso],
    );
    return res.rows.map((r) => mapWaveRow(r as Record<string, unknown>));
  }

  async hasActiveWave(fromUserId: string, toUserId: string, nowIso: string): Promise<boolean> {
    if (!isValidUuid(fromUserId) || !isValidUuid(toUserId)) return false;
    const res = await this.deps.getPool().query(
      `SELECT 1
       FROM public.radar_waves
       WHERE from_user_id = $1::uuid
         AND to_user_id = $2::uuid
         AND expires_at > $3::timestamptz
       LIMIT 1`,
      [fromUserId, toUserId, nowIso],
    );
    return res.rows.length > 0;
  }

  async recordWaveAtomic(input: RecordWaveAtomicInput): Promise<RecordWaveAtomicResult> {
    const pool = this.deps.getPool();
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SELECT pg_advisory_xact_lock(hashtext('radar_wave:' || $1))`, [
        input.fromUserId,
      ]);

      const activeRes = await client.query(
        `SELECT from_user_id, to_user_id, to_device_id, created_at, expires_at
         FROM public.radar_waves
         WHERE from_user_id = $1::uuid
           AND expires_at > $2::timestamptz
         ORDER BY created_at ASC`,
        [input.fromUserId, input.createdAtIso],
      );
      const activeWaves = activeRes.rows.map((r) => mapWaveRow(r as Record<string, unknown>));

      if (activeWaves.some((w) => w.to_user_id === input.toUserId)) {
        await client.query("COMMIT");
        return { status: "already_active", activeWaves };
      }

      if (activeWaves.length >= input.allowance) {
        await client.query("COMMIT");
        return { status: "limit_reached", activeWaves };
      }

      const insRes = await client.query(
        `INSERT INTO public.radar_waves (
           from_user_id, from_device_id, to_user_id, to_device_id, created_at, expires_at
         )
         VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::timestamptz, $6::timestamptz)
         ON CONFLICT (from_user_id, to_user_id) DO UPDATE SET
           from_device_id = EXCLUDED.from_device_id,
           to_device_id = EXCLUDED.to_device_id,
           created_at = EXCLUDED.created_at,
           expires_at = EXCLUDED.expires_at
         RETURNING from_user_id, to_user_id, to_device_id, created_at, expires_at`,
        [
          input.fromUserId,
          input.fromDeviceId && isValidUuid(input.fromDeviceId) ? input.fromDeviceId : null,
          input.toUserId,
          input.toDeviceId && isValidUuid(input.toDeviceId) ? input.toDeviceId : null,
          input.createdAtIso,
          input.expiresAtIso,
        ],
      );
      await client.query("COMMIT");
      const inserted = mapWaveRow(insRes.rows[0] as Record<string, unknown>);
      return { status: "created", activeWaves: [...activeWaves, inserted] };
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
  }
}
