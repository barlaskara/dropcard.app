import {
  DEFAULT_MAX_AGE,
  DEFAULT_MIN_AGE,
  DEFAULT_RADAR_RADIUS_KM,
  type AvatarConfigDto,
  type GenderOptionDto,
  type RadarBalanceDto,
} from "@dropnote/contracts";
import type { Pool } from "pg";
import { InternalError } from "../../../kernel/errors";
import type {
  DeviceAvatarSyncPatch,
  ProfileAccountContext,
  ProfileRepository,
  ProfileRow,
  ProfileUpsertPatch,
} from "../ports/ProfileRepository";

export interface PresenceMetaSnapshot {
  mb_p: number;
  lat?: number;
  lng?: number;
  locationLabel?: string;
  radiusKm?: number;
  joinedSpaceIds?: string[];
  activeSpaceIds?: string[];
  filterGenders?: GenderOptionDto[];
  filterMinAge?: number;
  filterMaxAge?: number;
  avatarConfig?: AvatarConfigDto;
  avatarSeed?: string;
  anonymity?: number;
}

export interface PostgresProfileRepositoryDeps {
  getPool: () => Pool;
  computeAccountBalances: (userId: string) => Promise<{
    balance: RadarBalanceDto;
    latestMeta: PresenceMetaSnapshot;
  }>;
  parseDevicePresence: (label: string | null | undefined) => PresenceMetaSnapshot;
  serializeDevicePresence: (meta: any) => string;
}

function normalizeGender(val: unknown): GenderOptionDto | null {
  return val === "woman" || val === "man" || val === "nonbinary" || val === "other" ? val : null;
}

export class PostgresProfileRepository implements ProfileRepository {
  constructor(private readonly deps: PostgresProfileRepositoryDeps) {}

  async findProfileByUserId(userId: string): Promise<ProfileRow | null> {
    const res = await this.deps.getPool().query(
      `SELECT id, first_name, age, photo_url, gender, bio, avatar_mode,
              avatar_seed, avatar_config, anonymity, interests
       FROM public.profiles
       WHERE id = $1
       LIMIT 1`,
      [userId],
    );
    const data = res.rows[0] as Record<string, any> | undefined;
    if (!data) return null;

    return {
      id: data.id,
      first_name: data.first_name ?? null,
      age: typeof data.age === "number" ? data.age : null,
      photo_url: data.photo_url ?? null,
      gender: normalizeGender(data.gender),
      bio: data.bio ?? null,
      avatar_mode: data.avatar_mode === "photo" && data.photo_url ? "photo" : "cartoon",
      avatar_seed: typeof data.avatar_seed === "string" && data.avatar_seed ? data.avatar_seed : null,
      avatar_config:
        data.avatar_config && typeof data.avatar_config === "object"
          ? (data.avatar_config as AvatarConfigDto)
          : null,
      anonymity:
        typeof data.anonymity === "number" && Number.isFinite(data.anonymity)
          ? data.anonymity
          : null,
      interests: Array.isArray(data.interests) ? data.interests : [],
    };
  }

  async getAccountContext(userId: string): Promise<ProfileAccountContext> {
    const [account, userRes] = await Promise.all([
      this.deps.computeAccountBalances(userId),
      this.deps
        .getPool()
        .query(
          `SELECT email_reminders_enabled, radar_enabled FROM public.users WHERE id = $1::uuid LIMIT 1`,
          [userId],
        ),
    ]);
    const userRow = userRes.rows[0] as
      | { email_reminders_enabled?: boolean; radar_enabled?: boolean }
      | undefined;
    const emailRemindersEnabled = userRow?.email_reminders_enabled ?? true;
    const radarEnabled = Boolean(userRow?.radar_enabled);
    const meta = account.latestMeta;
    const location =
      typeof meta.lat === "number" && typeof meta.lng === "number"
        ? {
            lat: meta.lat,
            lng: meta.lng,
            label: meta.locationLabel || "Current area",
          }
        : null;

    return {
      balance: account.balance,
      location,
      radiusKm: meta.radiusKm ?? DEFAULT_RADAR_RADIUS_KM,
      joinedSpaceIds: meta.joinedSpaceIds ?? ["open"],
      activeSpaceIds: meta.activeSpaceIds ?? ["open"],
      filters: {
        genders: meta.filterGenders ?? [],
        minAge: meta.filterMinAge ?? DEFAULT_MIN_AGE,
        maxAge: meta.filterMaxAge ?? DEFAULT_MAX_AGE,
      },
      avatarConfig: meta.avatarConfig ?? null,
      anonymity: typeof meta.anonymity === "number" && Number.isFinite(meta.anonymity) ? meta.anonymity : null,
      emailRemindersEnabled,
      radarEnabled,
    };
  }

  async updateEmailRemindersEnabled(userId: string, enabled: boolean): Promise<void> {
    try {
      await this.deps
        .getPool()
        .query(`UPDATE public.users SET email_reminders_enabled = $2 WHERE id = $1::uuid`, [
          userId,
          enabled,
        ]);
    } catch {
      throw new InternalError("Could not update email reminder preference.");
    }
  }

  async updateRadarEnabled(userId: string, enabled: boolean): Promise<void> {
    const pool = this.deps.getPool();
    try {
      await pool.query(`UPDATE public.users SET radar_enabled = $2 WHERE id = $1::uuid`, [
        userId,
        enabled,
      ]);
      if (!enabled) {
        await pool.query(`DELETE FROM public.pool_checkins WHERE user_id = $1::uuid`, [userId]);
      }
    } catch {
      throw new InternalError("Could not update Radar preference.");
    }
  }

  async upsertProfile(patch: ProfileUpsertPatch): Promise<void> {
    const cols: string[] = ["id"];
    const values: unknown[] = [patch.id];
    const updates: string[] = [];

    const allowed: Array<keyof ProfileUpsertPatch> = [
      "first_name",
      "age",
      "photo_url",
      "gender",
      "bio",
      "avatar_mode",
      "avatar_seed",
      "avatar_config",
      "anonymity",
      "interests",
    ];

    for (const key of allowed) {
      if (patch[key] !== undefined) {
        cols.push(key);
        const val = patch[key];
        values.push(key === "avatar_config" ? (val == null ? null : JSON.stringify(val)) : val);
        updates.push(`${key} = EXCLUDED.${key}`);
      }
    }

    const placeholders = cols.map((_, idx) => `$${idx + 1}`).join(", ");
    const conflictClause =
      updates.length > 0 ? `DO UPDATE SET ${updates.join(", ")}` : `DO NOTHING`;

    try {
      await this.deps.getPool().query(
        `INSERT INTO public.profiles (${cols.join(", ")})
         VALUES (${placeholders})
         ON CONFLICT (id) ${conflictClause}`,
        values,
      );
    } catch (err) {
      const code = (err as { code?: string } | null)?.code;
      console.error("[profile] upsertProfile failed:", code ?? "DB_ERROR");
      throw new InternalError("Could not save profile.");
    }
  }

  async syncDeviceAvatarPresence(
    deviceId: string,
    userId: string,
    patch: DeviceAvatarSyncPatch,
  ): Promise<void> {
    const pool = this.deps.getPool();
    const res = await pool.query(`SELECT label, user_id FROM public.devices WHERE id = $1 LIMIT 1`, [
      deviceId,
    ]);
    const dev = res.rows[0] as { label: string | null; user_id: string | null } | undefined;

    if (!dev || (dev.user_id && dev.user_id !== userId)) {
      return;
    }

    const current = this.deps.parseDevicePresence(dev.label);
    const nextMeta = {
      ...current,
      ...(patch.anonymity !== undefined ? { anonymity: patch.anonymity } : {}),
      ...(patch.avatarSeed !== undefined ? { avatarSeed: patch.avatarSeed } : {}),
      ...(patch.avatarConfig !== undefined
        ? { avatarConfig: patch.avatarConfig ?? undefined }
        : {}),
    };

    await pool.query(`UPDATE public.devices SET label = $1, user_id = $2 WHERE id = $3`, [
      this.deps.serializeDevicePresence(nextMeta),
      userId,
      deviceId,
    ]);
  }
}
